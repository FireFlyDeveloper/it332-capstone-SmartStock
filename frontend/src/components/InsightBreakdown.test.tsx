import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import type { AnalyticsInsightKey } from '../api'
import InsightBreakdown from './InsightBreakdown'

const interpretations: Partial<Record<AnalyticsInsightKey, string>> = {
  monthlySalesTransactions: 'Monthly sales and transactions are available.',
  monthlyGrossOrderValue: 'Monthly sales value is available.',
  annualPurchasedMaterials: 'Annual purchases are available.',
  inventoryMovement: 'Fast- and slow-moving items are identified.',
  demandForecast: 'Forecasts are based on historical demand.',
  stockPolicyPerformance: 'This should not appear; stock-policy effects are outside the manuscript objectives.',
  topOrderedProducts: 'This should not appear in the objective dropdown.',
  stockAlerts: 'This should not appear in the objective dropdown.',
}

describe('InsightBreakdown', () => {
  it('restores the Analysis dropdown with only the five revised manuscript objectives', () => {
    const html = renderToStaticMarkup(<InsightBreakdown interpretations={interpretations} />)

    expect(html).toContain('<summary')
    expect(html).toContain('Analysis</summary>')
    for (const objective of ['Objective 3.1:', 'Objective 3.2:', 'Objective 3.3:', 'Objective 3.4:', 'Objective 3.5:']) {
      expect(html).toContain(objective)
    }
    expect(html).toContain('Monthly sales and transactions are available.')
    expect(html).toContain('Annual purchases are available.')
    expect(html).toContain('Fast- and slow-moving items are identified.')
    expect(html).toContain('Forecasts are based on historical demand.')
    expect(html).toContain('Generate detailed reports that provide information for forecasting demand and track spending.')
    expect(html).not.toContain('stock-policy effects')
    expect(html).not.toContain('This should not appear')
    expect(html).not.toContain('Most ordered products')
  })

  it('shows a fallback when an objective has no AI interpretation', () => {
    const html = renderToStaticMarkup(<InsightBreakdown interpretations={{}} />)
    expect(html).toContain('No interpretation is available for this objective.')
  })
})
