import { describe, expect, it } from 'vitest'
import { formatForecastQuantity, isDiscreteForecastUnit, roundForecastQuantityForDisplay } from './forecastQuantity'

describe('forecast quantity display', () => {
  it('rounds discrete units up to whole units, including sheets', () => {
    expect(isDiscreteForecastUnit('sheet')).toBe(true)
    expect(roundForecastQuantityForDisplay(5.01, 'sheet')).toBe(6)
    expect(formatForecastQuantity(5.01, 'SHEETS')).toBe('6 SHEETS')
  })

  it('classifies every standard inventory unit consistently for forecast display', () => {
    expect(['pcs', 'unit', 'sheet'].every(isDiscreteForecastUnit)).toBe(true)
    expect(['sqm', 'meter', 'length'].every((unit) => !isDiscreteForecastUnit(unit))).toBe(true)
    expect(roundForecastQuantityForDisplay(5.01, 'pcs')).toBe(6)
    expect(formatForecastQuantity(5.01, 'meter')).toBe('5.01 meter')
  })

  it('preserves precision for continuous units', () => {
    expect(isDiscreteForecastUnit('sqm')).toBe(false)
    expect(formatForecastQuantity(5.01, 'sqm')).toBe('5.01 sqm')
  })
})
