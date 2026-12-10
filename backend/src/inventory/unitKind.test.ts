import { describe, expect, it } from 'vitest';
import { getStandardForecastUnitKind, resolveForecastUnitKind } from './unitKind.js';

describe('inventory forecast unit mapping', () => {
  it('maps only the six standard Inventory editor labels', () => {
    expect(['pcs', 'unit', 'sheet'].map(getStandardForecastUnitKind)).toEqual(['discrete', 'discrete', 'discrete']);
    expect(['sqm', 'meter', 'length'].map(getStandardForecastUnitKind)).toEqual(['continuous', 'continuous', 'continuous']);
  });

  it('does not infer a physical type from nonstandard legacy labels', () => {
    for (const unit of ['pc', 'piece', 'box', 'legacy-pack']) {
      expect(resolveForecastUnitKind(unit)).toBeNull();
    }
    expect(resolveForecastUnitKind('legacy-pack', 'discrete')).toBe('discrete');
    expect(resolveForecastUnitKind('legacy-length', 'continuous')).toBe('continuous');
  });

  it('keeps standard mappings fixed even if a conflicting explicit value is supplied', () => {
    expect(resolveForecastUnitKind('sheet', 'continuous')).toBe('discrete');
    expect(resolveForecastUnitKind('meter', 'discrete')).toBe('continuous');
  });
});
