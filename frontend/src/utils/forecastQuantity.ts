import { resolveForecastUnitKind, type ForecastUnitKind } from './unitKind';

export type { ForecastUnitKind } from './unitKind';

export function isDiscreteForecastUnit(unit: string, unitKind?: ForecastUnitKind): boolean {
  return resolveForecastUnitKind(unit, unitKind) === 'discrete';
}

export function roundForecastQuantityForDisplay(value: number, unit: string, unitKind?: ForecastUnitKind): number | null {
  if (!Number.isFinite(value) || !resolveForecastUnitKind(unit, unitKind)) return null;
  return isDiscreteForecastUnit(unit, unitKind) ? Math.ceil(value) : value;
}

export function formatForecastQuantity(value: number, unit: string, unitKind?: ForecastUnitKind): string {
  const displayed = roundForecastQuantityForDisplay(value, unit, unitKind);
  if (displayed === null) return `Needs unit mapping (${unit})`;
  return `${displayed.toLocaleString(undefined, { maximumFractionDigits: 2 })} ${unit}`;
}
