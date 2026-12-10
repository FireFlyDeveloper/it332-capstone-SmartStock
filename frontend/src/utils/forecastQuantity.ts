const DISCRETE_FORECAST_UNITS = new Set([
  'pc', 'pcs', 'piece', 'pieces', 'unit', 'units', 'box', 'boxes', 'set', 'sets', 'sheet', 'sheets',
])

export function isDiscreteForecastUnit(unit: string): boolean {
  return DISCRETE_FORECAST_UNITS.has(unit.trim().toLowerCase())
}

export function roundForecastQuantityForDisplay(value: number, unit: string): number {
  return Number.isFinite(value) && isDiscreteForecastUnit(unit) ? Math.ceil(value) : value
}

export function formatForecastQuantity(value: number, unit: string): string {
  const displayed = roundForecastQuantityForDisplay(value, unit)
  return `${displayed.toLocaleString(undefined, { maximumFractionDigits: 2 })} ${unit}`
}
