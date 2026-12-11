import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import DemandForecastEvidence from './DemandForecastEvidence'
import demandForecastEvidenceSource from './DemandForecastEvidence.tsx?raw'
import { buildForecastChartData, forecastTargetMonth } from './forecastEvidenceUtils'
import type { DemandForecastBacktestPeriod, DemandForecastProduct } from '../api'

const product: DemandForecastProduct = {
  productId: 'p-1', sku: 'SKU-1', name: 'Clear Glass Panel', category: 'glass', unit: 'sqm', price: 100,
  currentStock: 4, reorderPoint: 2,
  history: [{ month: '2026-08', quantity: 5 }, { month: '2026-09', quantity: 7 }],
  positiveMonths: 3, forecastQuantity: 6.25, status: 'available', stockCoverageDays: 19,
  recommendedOrderQuantity: 5, policyAssessment: 'adequate',
}

const backtestPeriods: DemandForecastBacktestPeriod[] = [
  { month: '2026-09', positiveHistoryMonths: 3, forecastQuantity: 5.5, actualQuantity: 7, absoluteError: 1.5 },
  { month: '2026-10', positiveHistoryMonths: 4, forecastQuantity: 6, actualQuantity: 4, absoluteError: 2 },
]

describe('DemandForecastEvidence', () => {
  it('plots historical actuals, historical forecasts, and the forecast target on one product chart', () => {
    const chart = buildForecastChartData(backtestPeriods, '2026-11', product.forecastQuantity, 3, 12, 3)

    expect(chart).toEqual([
      { month: '2026-09', forecastQuantity: 5.5, actualQuantity: 7, absoluteError: 1.5, positiveHistoryMonths: 3, historyMonths: 12, minimumPositiveMonths: 3, isFutureEstimate: false },
      { month: '2026-10', forecastQuantity: 6, actualQuantity: 4, absoluteError: 2, positiveHistoryMonths: 4, historyMonths: 12, minimumPositiveMonths: 3, isFutureEstimate: false },
      { month: '2026-11', forecastQuantity: 6.25, actualQuantity: null, absoluteError: null, positiveHistoryMonths: 3, historyMonths: 12, minimumPositiveMonths: 3, isFutureEstimate: true },
    ])
  })

  it('uses the current calendar month as the forecast target month', () => {
    expect(forecastTargetMonth('2026-11-28T23:45:00.000Z')).toBe('2026-11')
    expect(forecastTargetMonth('not-a-date')).toBe('Forecast target')
  })

  it('renders the selected product in an accessible modal instead of a product selector', () => {
    const html = renderToStaticMarkup(<DemandForecastEvidence product={product} onClose={() => undefined} />)

    expect(html).toContain('role="dialog"')
    expect(html).toContain('aria-modal="true"')
    expect(html).toContain('border-indigo-100 bg-indigo-50 p-4')
    expect(html).not.toContain('bg-indigo-50/40')
    expect(html).toContain('Forecast vs actual sales')
    expect(html).toContain('Clear Glass Panel')
    expect(html).toContain('Close forecast graph')
    expect(html).not.toContain('<select')
    expect(html).toContain('Checking historical months')
  })

  it('keeps the chart table inside a screen-reader-only wrapper', () => {
    expect(demandForecastEvidenceSource).toMatch(/<div className="sr-only">\s*<table>/)
    expect(demandForecastEvidenceSource).not.toContain('<table className="sr-only">')
    expect(demandForecastEvidenceSource).toContain('<ResponsiveContainer className="min-w-0 overflow-hidden"')
  })
})
