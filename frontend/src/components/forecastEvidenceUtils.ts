import type { DemandForecastBacktestPeriod } from '../api'
import { roundForecastQuantityForDisplay } from '../utils/forecastQuantity'

export interface ForecastChartPoint {
  month: string
  forecastQuantity: number | null
  actualQuantity: number | null
  absoluteError: number | null
  previousMonthForecastQuantity: number | null
  previousMonthAbsoluteError: number | null
  positiveHistoryMonths: number
  historyMonths: number
  minimumPositiveMonths: number
  isMonthToDate: boolean
  isFutureEstimate: boolean
}

export function buildForecastChartData(
  periods: DemandForecastBacktestPeriod[],
  targetMonth: string,
  targetEstimate: number | null,
  targetPositiveHistoryMonths: number,
  historyMonths: number,
  minimumPositiveMonths: number,
  targetActualQuantity: number | null,
  unit: string,
): ForecastChartPoint[] {
  return [
    ...periods.map((period) => ({
      month: period.month,
      forecastQuantity: period.forecastQuantity === null
        ? null
        : roundForecastQuantityForDisplay(period.forecastQuantity, unit),
      actualQuantity: period.actualQuantity,
      absoluteError: period.absoluteError,
      previousMonthForecastQuantity: roundForecastQuantityForDisplay(period.previousMonthForecastQuantity, unit),
      previousMonthAbsoluteError: period.previousMonthAbsoluteError,
      positiveHistoryMonths: period.positiveHistoryMonths,
      historyMonths,
      minimumPositiveMonths,
      isMonthToDate: false,
      isFutureEstimate: false,
    })),
    {
      month: targetMonth,
      forecastQuantity: targetEstimate === null
        ? null
        : roundForecastQuantityForDisplay(targetEstimate, unit),
      actualQuantity: targetActualQuantity,
      absoluteError: null,
      previousMonthForecastQuantity: periods.length
        ? roundForecastQuantityForDisplay(periods[periods.length - 1].actualQuantity, unit)
        : null,
      previousMonthAbsoluteError: null,
      positiveHistoryMonths: targetPositiveHistoryMonths,
      historyMonths,
      minimumPositiveMonths,
      isMonthToDate: true,
      isFutureEstimate: true,
    },
  ]
}

export function forecastTargetMonth(generatedAt: string): string {
  const generatedDate = new Date(generatedAt)
  if (Number.isNaN(generatedDate.getTime())) return 'Forecast target'
  return new Date(Date.UTC(generatedDate.getUTCFullYear(), generatedDate.getUTCMonth(), 1)).toISOString().slice(0, 7)
}
