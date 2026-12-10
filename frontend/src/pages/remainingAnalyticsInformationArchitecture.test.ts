import { describe, expect, it } from 'vitest';
import inventory from './Inventory.tsx?raw';
import orders from './Orders.tsx?raw';
import delivery from './Delivery.tsx?raw';
import reports from './Reports.tsx?raw';
import dailySales from './DailySales.tsx?raw';
import analytics from './Analytics.tsx?raw';
import workbook from '../components/ImportedWorkbookDashboard.tsx?raw';
import forecastEvidence from '../components/DemandForecastEvidence.tsx?raw';
import forecastUtils from '../components/forecastEvidenceUtils.ts?raw';

describe('remaining analytics information architecture', () => {
  it('keeps historical visualizations on Analytics rather than operational list pages', () => {
    const operationalPages = [inventory, orders, delivery, reports, dailySales];
    for (const page of operationalPages) {
      expect(page).not.toMatch(/<(?:AreaChart|BarChart|LineChart|PieChart|ComposedChart)\b/);
    }
    expect(analytics).toMatch(/<(?:AreaChart|BarChart|LineChart|PieChart|ComposedChart)\b/);
    expect(analytics.match(/<ResponsiveContainer className="min-w-0 overflow-hidden"/g)).toHaveLength(2);
  });

  it('keeps repeated-looking counts beside their task data and filters', () => {
    expect(inventory.indexOf('/* Stats */')).toBeLessThan(inventory.indexOf('{/* Products Table */}'));
    expect(orders.indexOf('Total Orders')).toBeLessThan(orders.indexOf('/* ── Order cards'));
    expect(delivery.indexOf('Delivery Orders')).toBeLessThan(delivery.indexOf('Deliveries Grid'));
    expect(dailySales).toContain('summary totals do not change with list filters');
  });

  it('keeps imported workbook amounts and counts identified as a separate source', () => {
    expect(workbook).toContain('Historical source records, kept separate from current operational inventory and orders.');
    expect(workbook).toContain('Reported order amounts by month');
    expect(workbook).toContain('No stock or movements were created');
  });

  it('removes repeated totals and metric-by-metric prose when the visual already carries the analysis', () => {
    expect(analytics).not.toContain('Order Records');
    expect(analytics).not.toContain('title={formatCurrency(totalInventoryValue)}');
    expect(analytics).not.toContain('monthlyMovementChartRows.reduce');
    expect(analytics).toContain('<InsightBreakdown');
    expect(analytics).toContain('Monthly Gross Sales');
    expect(analytics).toContain('Monthly Order Transactions');
    expect(analytics).toContain('Annual Purchased materials');
    expect(analytics).toContain('Movement by Product');
    expect(analytics).toContain('Sales Estimate for Next Month');
    expect(analytics).toContain('aria-label={`View forecast graph for ${item.name}`}');
    expect(analytics).not.toContain('Load more estimates');
    expect(analytics).not.toContain('Gross Order Value');
    expect(analytics).not.toContain('Actual Selling Price vs');
    expect(analytics).not.toContain('Stock at Listed Prices by Category');
    expect(analytics).not.toContain('Monthly Stock Inflow');
    expect(analytics).not.toContain('Inventory and Order Snapshot');
    expect(analytics).not.toContain('Most Ordered Products');
    expect(analytics).not.toContain('Stock Alerts');
    expect(analytics).toContain('Suggested restock');
    expect(analytics).not.toContain('/* Key Metrics */');
  });

  it('does not surface the low-signal AI confidence badge', () => {
    expect(analytics).toContain('Configured model: {aiInsight.model}');
    expect(analytics).not.toContain('How sure:');
    expect(analytics).not.toContain('aiInsight.confidence');
  });

  it('surfaces AI request failures as an accessible alert', () => {
    expect(analytics).toContain("setAiInsightError(error instanceof Error ? error.message : 'The AI could not prepare the analytics summary. Please try again.');");
    expect(analytics).toContain('{aiInsightError && <p role="alert"');
    expect(analytics).toContain('if (requestId === aiInsightRequestRef.current) setAiInsightLoading(false);');
  });

  it('debounces AI insight refreshes for delivery-date edits only', () => {
    expect(analytics).toContain('const aiInsightDateRangeRef = useRef({ fromDate, toDate });');
    expect(analytics).toContain('generateInsightsRef.current = generateInsights;');
    expect(analytics).toContain('void generateInsightsRef.current();');
    expect(analytics).toContain('}, 500);');
    expect(analytics).toContain('return () => window.clearTimeout(timeout);');
    expect(analytics).toContain('}, [fromDate, toDate]);');
  });

  it('uses a single-product visual forecast-versus-actual chart with an accessible data table', () => {
    expect(forecastEvidence).toContain('<ComposedChart data={chartData}');
    expect(forecastEvidence).toContain('Forecast vs actual sales');
    expect(forecastUtils).toContain('targetEstimate');
    expect(forecastUtils).toContain('positiveHistoryMonths');
    expect(forecastEvidence).toContain('Absolute error:');
    expect(forecastEvidence).toContain('className="sr-only"');
    expect(analytics).toContain('onScroll={handleForecastScroll}');
    expect(analytics).toContain('root: forecastScrollerRef.current');
    expect(forecastEvidence).not.toContain('<select');
  });
});
