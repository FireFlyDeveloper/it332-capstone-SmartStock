import { useEffect, useState } from 'react'
import { Bar, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { getDemandForecastBacktest, type DemandForecastBacktestResponse, type DemandForecastProduct } from '../api'
import { buildForecastChartData, forecastTargetMonth, type ForecastChartPoint } from './forecastEvidenceUtils'
import { formatForecastQuantity, isDiscreteForecastUnit } from '../utils/forecastQuantity'

interface Props {
  product: DemandForecastProduct
  onClose: () => void
}

function quantity(value: number, unit: string): string {
  return `${value.toLocaleString(undefined, { maximumFractionDigits: 2 })} ${unit}`
}

function percentage(value: number | null): string {
  return value === null ? 'not available' : `${value.toLocaleString(undefined, { maximumFractionDigits: 2 })}%`
}

export default function DemandForecastEvidence({ product, onClose }: Props) {
  const selectedProduct = product
  const [backtest, setBacktest] = useState<DemandForecastBacktestResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError('')
    setBacktest(null)
    getDemandForecastBacktest({ productId: selectedProduct.productId, months: 6, historyMonths: 12 })
      .then((result) => { if (!cancelled) setBacktest(result) })
      .catch((reason: unknown) => {
        if (!cancelled) setError(reason instanceof Error ? reason.message : 'Could not load forecast validation.')
      })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [selectedProduct?.productId])


  const chartData = backtest
    ? buildForecastChartData(
      backtest.periods,
      forecastTargetMonth(backtest.generatedAt),
      selectedProduct.forecastQuantity,
      selectedProduct.positiveMonths,
      backtest.historyMonths,
      backtest.minimumPositiveMonths,
      Number.isFinite(selectedProduct.currentMonthToDateQuantity) ? selectedProduct.currentMonthToDateQuantity : null,
      selectedProduct.unit,
      selectedProduct.unitKind,
    )
    : []

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/55 p-3 sm:p-6"
      onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="forecast-evidence-heading"
        className="max-h-[92vh] w-full max-w-5xl overflow-y-auto rounded-2xl border border-indigo-100 bg-indigo-50/40 p-4 shadow-2xl sm:p-6"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 id="forecast-evidence-heading" className="font-bold text-slate-900">Forecast vs actual sales</h2>
            <p className="mt-1 text-sm font-semibold text-indigo-900">{selectedProduct.name} <span className="font-normal text-slate-600">({selectedProduct.sku})</span></p>
            <p className="mt-1 max-w-3xl text-xs leading-relaxed text-slate-600">
              For discrete units, forecast values round up to whole units for display; backtest errors use two-decimal SES forecasts. Each estimate uses the preceding 12 complete UTC months; current-month actuals are separate and excluded from fitting.
            </p>
          </div>
          <button
            type="button"
            autoFocus
            aria-label="Close forecast graph"
            onClick={onClose}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            Close
          </button>
        </div>

        <div className="mt-4 rounded-xl border border-slate-200 bg-white p-3" aria-label={`Forecast chart for ${selectedProduct.name}`}>
          {loading ? <p role="status" className="py-16 text-center text-sm text-slate-500">Checking historical months…</p>
            : error ? <p role="alert" className="py-16 text-center text-sm text-rose-700">{error}</p>
              : backtest && chartData.length > 0 ? <>
                <p className="mb-2 text-xs font-semibold text-slate-600">Monthly quantity · {selectedProduct.unit}</p>
                <div className="h-64 min-w-0" role="img" aria-label={`Monthly forecast compared with actual sales for ${selectedProduct.name}`}>
                  <ResponsiveContainer className="min-w-0 overflow-hidden" width="100%" height="100%">
                    <ComposedChart data={chartData} margin={{ top: 8, right: 12, left: 4, bottom: 4 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                      <YAxis allowDecimals={!isDiscreteForecastUnit(selectedProduct.unit, selectedProduct.unitKind)} tick={{ fontSize: 11 }} width={54} />
                      <Tooltip content={({ active, payload }) => {
                        const point = payload?.[0]?.payload as ForecastChartPoint | undefined
                        if (!active || !point) return null
                        const eligible = point.positiveHistoryMonths >= point.minimumPositiveMonths
                        return <div className="rounded-lg border border-slate-200 bg-white p-3 text-xs shadow-lg">
                          <p className="mb-2 font-bold text-slate-900">{point.month}{point.isMonthToDate ? ' · current month' : point.isFutureEstimate ? ' · forecast target' : ''}</p>
                          <p>{point.isMonthToDate ? 'Actual sales to date' : 'Actual sales'}: {point.actualQuantity === null ? 'not available yet' : quantity(point.actualQuantity, selectedProduct.unit)}</p>
                          <p>SES forecast: {point.forecastQuantity === null ? 'unavailable' : formatForecastQuantity(point.forecastQuantity, selectedProduct.unit, selectedProduct.unitKind)}</p>
                          <p>Previous-month baseline: {point.previousMonthForecastQuantity === null ? 'unavailable' : formatForecastQuantity(point.previousMonthForecastQuantity, selectedProduct.unit, selectedProduct.unitKind)}</p>
                          <p>SES absolute error: {point.absoluteError === null ? (point.isMonthToDate ? 'not compared until month closes' : '—') : quantity(point.absoluteError, selectedProduct.unit)}</p>
                          <p>Baseline absolute error: {point.previousMonthAbsoluteError === null ? (point.isMonthToDate ? 'not compared until month closes' : '—') : quantity(point.previousMonthAbsoluteError, selectedProduct.unit)}</p>
                          <p className="mt-2 text-slate-600">History: {point.positiveHistoryMonths}/{point.historyMonths} positive months (minimum {point.minimumPositiveMonths}); {eligible ? 'eligible' : 'insufficient history'}</p>
                        </div>
                      }} />
                      <Legend />
                      <Bar dataKey="actualQuantity" name="Actual sales" fill="#0ea5e9" radius={[4, 4, 0, 0]} />
                      <Line dataKey="forecastQuantity" name="SES forecast" type="monotone" stroke="#7c3aed" strokeWidth={3} connectNulls={false} dot={{ r: 3 }} activeDot={{ r: 5 }} />
                      <Line dataKey="previousMonthForecastQuantity" name="Previous-month baseline" type="monotone" stroke="#f97316" strokeWidth={2} strokeDasharray="5 4" connectNulls={false} dot={{ r: 2 }} activeDot={{ r: 4 }} />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
                <div className="sr-only">
                  <table>
                    <caption>Forecast and actual monthly quantities for {selectedProduct.name}, in {selectedProduct.unit}</caption>
                    <thead><tr><th>Month</th><th>SES forecast</th><th>Previous-month baseline</th><th>Actual sales (current month to date)</th><th>SES absolute error</th><th>Baseline absolute error</th><th>Positive history months</th><th>History window months</th><th>Eligibility</th></tr></thead>
                    <tbody>{chartData.map((point) => <tr key={point.month}>
                      <th scope="row">{point.month}{point.isMonthToDate ? ' (current month-to-date actual)' : point.isFutureEstimate ? ' (forecast target)' : ''}</th>
                      <td>{point.forecastQuantity === null ? 'Unavailable' : formatForecastQuantity(point.forecastQuantity, selectedProduct.unit, selectedProduct.unitKind)}</td>
                      <td>{point.previousMonthForecastQuantity === null ? 'Unavailable' : formatForecastQuantity(point.previousMonthForecastQuantity, selectedProduct.unit, selectedProduct.unitKind)}</td>
                      <td>{point.actualQuantity === null ? 'Not available yet' : quantity(point.actualQuantity, selectedProduct.unit)}</td>
                      <td>{point.absoluteError === null ? '—' : quantity(point.absoluteError, selectedProduct.unit)}</td>
                      <td>{point.previousMonthAbsoluteError === null ? '—' : quantity(point.previousMonthAbsoluteError, selectedProduct.unit)}</td>
                      <td>{point.positiveHistoryMonths}</td>
                      <td>{point.historyMonths}</td>
                      <td>{point.positiveHistoryMonths >= point.minimumPositiveMonths ? 'Eligible' : 'Insufficient history'}</td>
                    </tr>)}</tbody>
                  </table>
                </div>
                <p className="mt-3 text-xs text-slate-600">
                  Current-month actual sales are month-to-date and are excluded from forecast fitting and error scoring. Historical fit is not a guarantee. Absolute error: |actual − forecast|. SES MAE: <strong>{backtest.summary.meanAbsoluteError === null ? 'not available' : quantity(backtest.summary.meanAbsoluteError, selectedProduct.unit)}</strong>; SES WAPE: <strong>{percentage(backtest.summary.weightedAbsolutePercentageError)}</strong>. Previous-month baseline MAE: <strong>{backtest.summary.previousMonthBaseline.meanAbsoluteError === null ? 'not available' : quantity(backtest.summary.previousMonthBaseline.meanAbsoluteError, selectedProduct.unit)}</strong>; baseline WAPE: <strong>{percentage(backtest.summary.previousMonthBaseline.weightedAbsolutePercentageError)}</strong>. Metrics use the same {backtest.summary.evaluatedMonths} eligible completed month{backtest.summary.evaluatedMonths === 1 ? '' : 's'} and {quantity(backtest.summary.totalActualQuantity, selectedProduct.unit)} total actual sales. WAPE is total absolute error divided by total actual quantity; it is unavailable when that denominator is zero.
                </p>
              </>
                : <p className="py-16 text-center text-sm text-slate-600">No forecast-validation months are available yet.</p>}
        </div>
      </section>
    </div>
  )
}
