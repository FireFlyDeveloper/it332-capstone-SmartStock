import { describe, expect, it } from 'vitest';
import inventory from './Inventory.tsx?raw';
import orders from './Orders.tsx?raw';
import delivery from './Delivery.tsx?raw';
import reports from './Reports.tsx?raw';
import dailySales from './DailySales.tsx?raw';
import analytics from './Analytics.tsx?raw';
import forecastEvidence from '../components/DemandForecastEvidence.tsx?raw';
import forecastUtils from '../components/forecastEvidenceUtils.ts?raw';

describe('remaining analytics information architecture', () => {
  it('keeps historical visualizations on Analytics rather than operational list pages', () => {
    const operationalPages = [inventory, orders, delivery, reports, dailySales];
    for (const page of operationalPages) {
      expect(page).not.toMatch(/<(?:AreaChart|BarChart|LineChart|PieChart|ComposedChart)\b/);
    }
    expect(analytics).toMatch(/<(?:AreaChart|BarChart|LineChart|PieChart|ComposedChart)\b/);
  });

  it('keeps repeated-looking counts beside their task data and filters', () => {
    expect(inventory.indexOf('/* Stats */')).toBeLessThan(inventory.indexOf('{/* Products Table */}'));
    expect(orders.indexOf('Total Orders')).toBeLessThan(orders.indexOf('/* ── Order cards'));
    expect(delivery.indexOf('Delivery Orders')).toBeLessThan(delivery.indexOf('Deliveries Grid'));
    expect(dailySales).toContain('summary totals do not change with list filters');
  });

  it('keeps manuscript-aligned analytics and removes unrelated inventory/order panels', () => {
    expect(analytics).toContain('Monthly Gross Sales');
    expect(analytics).toContain('Monthly Order Transactions');
    expect(analytics).toContain('Annual Purchased materials');
    expect(analytics).toContain('Movement by Product');
    expect(analytics).toContain('Sales Estimate for Next Month');
    expect(analytics).toContain('SmartStock Insights');

    for (const outOfScope of [
      'Monthly Gross Order Value',
      'Actual Selling Price vs',
      'Stock Status',
      'Stock at Listed Prices by Category',
      'Most Ordered Products',
      'Fewest Ordered Products',
      'Monthly Stock Inflow',
      'Inventory and Order Snapshot',
      'Stock Alerts',
      'Suggested restock',
      'Days of supply',
    ]) {
      expect(analytics).not.toContain(outOfScope);
    }
    expect(analytics).toContain('<InsightBreakdown interpretations={aiInsight.interpretations} />');
    expect(analytics).toContain('aria-label={`View forecast graph for ${item.name}`}');
    expect(analytics).toContain('onScroll={handleForecastScroll}');
    expect(analytics).toContain("typeof IntersectionObserver === 'undefined'");
    expect(analytics).not.toContain('Load more estimates');
    expect(analytics).not.toContain('/* Key Metrics */');
  });

  it('uses a single-product visual forecast-versus-actual chart with an accessible data table', () => {
    expect(forecastEvidence).toContain('<ComposedChart data={chartData}');
    expect(forecastEvidence).toContain('Forecast vs actual sales');
    expect(forecastUtils).toContain('targetEstimate');
    expect(forecastUtils).toContain('positiveHistoryMonths');
    expect(forecastEvidence).toContain('Absolute error:');
    expect(forecastEvidence).toContain('className="sr-only"');
  });

  it('constrains both Analytics chart containers against narrow-viewport overflow', () => {
    expect(analytics.match(/<ResponsiveContainer className="min-w-0 overflow-hidden"/g)).toHaveLength(2);
  });
});
