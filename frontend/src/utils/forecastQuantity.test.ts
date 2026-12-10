import { describe, expect, it } from 'vitest'
import { formatForecastQuantity, isDiscreteForecastUnit, roundForecastQuantityForDisplay } from './forecastQuantity'

describe('forecast quantity display', () => {
  it('rounds discrete units up to whole units, including sheets', () => {
    expect(isDiscreteForecastUnit('sheet')).toBe(true)
    expect(roundForecastQuantityForDisplay(5.01, 'sheet')).toBe(6)
    expect(formatForecastQuantity(5.01, 'SHEET')).toBe('6 SHEET')
  })

  it('classifies every standard inventory unit consistently for forecast display', () => {
    expect(['pcs', 'unit', 'sheet'].every((unit) => isDiscreteForecastUnit(unit))).toBe(true)
    expect(['sqm', 'meter', 'length'].every((unit) => !isDiscreteForecastUnit(unit))).toBe(true)
    expect(roundForecastQuantityForDisplay(5.01, 'pcs')).toBe(6)
    expect(formatForecastQuantity(5.01, 'meter')).toBe('5.01 meter')
  })

  it('preserves precision for continuous units', () => {
    expect(isDiscreteForecastUnit('sqm')).toBe(false)
    expect(formatForecastQuantity(5.01, 'sqm')).toBe('5.01 sqm')
  })

  it('requires an explicit mapping for nonstandard labels and honors that mapping', () => {
    expect(isDiscreteForecastUnit('piece')).toBe(false)
    expect(roundForecastQuantityForDisplay(5.01, 'legacy-pack')).toBeNull()
    expect(formatForecastQuantity(5.01, 'legacy-pack')).toBe('Needs unit mapping (legacy-pack)')
    expect(roundForecastQuantityForDisplay(5.01, 'legacy-pack', 'discrete')).toBe(6)
    expect(formatForecastQuantity(5.01, 'legacy-meter', 'continuous')).toBe('5.01 legacy-meter')
  })
})
