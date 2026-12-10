import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import DemandForecastEvidence from './DemandForecastEvidence'
import demandForecastEvidenceSource from './DemandForecastEvidence.tsx?raw'
import { buildForecastChartData, forecastTargetMonth } from './forecastEvidenceUtils'
import type { DemandForecastBacktestPeriod, DemandForecastProduct } from '../api'

const product: DemandForecastProduct = {
  productId: 'p-1', sku: 'SKU-1', name: 'Clear Glass Panel', category: 'glass', unit: 'sqm', price: 100,
  currentStock: 4, reorderPoint: 2, currentMonthToDateQuantity: 8.5,
  history: [{ month: '2026-08', quantity: 5 }, { month: '2026-09', quantity: 7 }],
  positiveMonths: 3, forecastQuantity: 6.25, status: 'available', stockCoverageDays: 19,
  recommendedOrderQuantity: 5, policyAssessment: 'adequate',
}

const backtestPeriods: DemandForecastBacktestPeriod[] = [
  { month: '2026-09', positiveHistoryMonths: 3, forecastQuantity: 5.5, actualQuantity: 7, absoluteError: 1.5, previousMonthForecastQuantity: 5, previousMonthAbsoluteError: 2 },
  { month: '2026-10', positiveHistoryMonths: 4, forecastQuantity: 6, actualQuantity: 4, absoluteError: 2, previousMonthForecastQuantity: 7, previousMonthAbsoluteError: 3 },
]

describe('DemandForecastEvidence', () => {
  it('plots historical actuals, historical forecasts, and the next-month estimate on one product chart', () => {
    const chart = buildForecastChartData(backtestPeriods, '2026-11', product.forecastQuantity, 3, 12, 3, product.currentMonthToDateQuantity, product.unit)

    expect(chart).toEqual([
      { month: '2026-09', forecastQuantity: 5.5, actualQuantity: 7, absoluteError: 1.5, previousMonthForecastQuantity: 5, previousMonthAbsoluteError: 2, positiveHistoryMonths: 3, historyMonths: 12, minimumPositiveMonths: 3, isMonthToDate: false, isFutureEstimate: false },
      { month: '2026-10', forecastQuantity: 6, actualQuantity: 4, absoluteError: 2, previousMonthForecastQuantity: 7, previousMonthAbsoluteError: 3, positiveHistoryMonths: 4, historyMonths: 12, minimumPositiveMonths: 3, isMonthToDate: false, isFutureEstimate: false },
      { month: '2026-11', forecastQuantity: 6.25, actualQuantity: 8.5, absoluteError: null, previousMonthForecastQuantity: 4, previousMonthAbsoluteError: null, positiveHistoryMonths: 3, historyMonths: 12, minimumPositiveMonths: 3, isMonthToDate: true, isFutureEstimate: true },
    ])
  })

  it('does not fabricate a current-month actual when the API omits it', () => {
    const chart = buildForecastChartData(backtestPeriods, '2026-11', product.forecastQuantity, 3, 12, 3, null, product.unit)
    expect(chart.at(-1)).toMatchObject({ month: '2026-11', actualQuantity: null, absoluteError: null, isMonthToDate: true })
  })

  it('rounds discrete forecast series up for display without changing actual sales', () => {
    const chart = buildForecastChartData(backtestPeriods, '2026-11', 6.25, 3, 12, 3, 8.5, 'sheet')

    expect(chart.map((point) => point.forecastQuantity)).toEqual([6, 6, 7])
    expect(chart.map((point) => point.previousMonthForecastQuantity)).toEqual([5, 7, 4])
    expect(chart.map((point) => point.actualQuantity)).toEqual([7, 4, 8.5])
    expect(chart.map((point) => point.absoluteError)).toEqual([1.5, 2, null])
    expect(chart.map((point) => point.previousMonthAbsoluteError)).toEqual([2, 3, null])
  })

  it('uses an explicit custom mapping for forecast chart rounding and withholds unknown forecasts', () => {
    const mapped = buildForecastChartData(backtestPeriods, '2026-11', 6.25, 3, 12, 3, 8.5, 'legacy-pack', 'discrete')
    expect(mapped.map((point) => point.forecastQuantity)).toEqual([6, 6, 7])
    expect(mapped.map((point) => point.actualQuantity)).toEqual([7, 4, 8.5])

    const unknown = buildForecastChartData(backtestPeriods, '2026-11', 6.25, 3, 12, 3, 8.5, 'legacy-label')
    expect(unknown.every((point) => point.forecastQuantity === null && point.previousMonthForecastQuantity === null)).toBe(true)
    expect(unknown.map((point) => point.actualQuantity)).toEqual([7, 4, 8.5])
  })

  it('uses the current calendar month as the next target after the last complete history month', () => {
    expect(forecastTargetMonth('2026-11-28T23:45:00.000Z')).toBe('2026-11')
    expect(forecastTargetMonth('not-a-date')).toBe('Forecast target')
  })

  it('renders the selected product in an accessible modal instead of a product selector', () => {
    const html = renderToStaticMarkup(<DemandForecastEvidence product={product} onClose={() => undefined} />)

    expect(html).toContain('role="dialog"')
    expect(html).toContain('aria-modal="true"')
    expect(html).toContain('Forecast vs actual sales')
    expect(html).toContain('Clear Glass Panel')
    expect(html).toContain('Close forecast graph')
    expect(html).not.toContain('<select')
    expect(html).toContain('Checking historical months')
  })


  it('clips the accessible data table inside its screen-reader-only wrapper', () => {
    expect(demandForecastEvidenceSource).toMatch(/<div className="sr-only">\s*<table>/)
    expect(demandForecastEvidenceSource).not.toContain('<table className="sr-only">')
    expect(demandForecastEvidenceSource).toContain('<ResponsiveContainer className="min-w-0 overflow-hidden"')
  })
})