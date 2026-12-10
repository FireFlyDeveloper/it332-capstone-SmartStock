export type ForecastUnitKind = 'discrete' | 'continuous';

const STANDARD_UNIT_KINDS: Readonly<Record<string, ForecastUnitKind>> = {
  pcs: 'discrete',
  unit: 'discrete',
  sheet: 'discrete',
  sqm: 'continuous',
  meter: 'continuous',
  length: 'continuous',
};

export function isForecastUnitKind(value: unknown): value is ForecastUnitKind {
  return value === 'discrete' || value === 'continuous';
}

export function getStandardForecastUnitKind(unit: string): ForecastUnitKind | null {
  return STANDARD_UNIT_KINDS[unit.trim().toLowerCase()] ?? null;
}

export function resolveForecastUnitKind(unit: string, explicitKind?: unknown): ForecastUnitKind | null {
  return getStandardForecastUnitKind(unit) ?? (isForecastUnitKind(explicitKind) ? explicitKind : null);
}

export function hasForecastUnitMapping(unit: string, explicitKind?: unknown): boolean {
  return resolveForecastUnitKind(unit, explicitKind) !== null;
}
