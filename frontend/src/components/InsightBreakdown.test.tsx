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
  stockPolicyPerformance: 'This should not appear; stock-policy effects are outside the analysis.',
  topOrderedProducts: 'This should not appear in the analysis.',
  stockAlerts: 'This should not appear in the analysis.',
}

describe('InsightBreakdown', () => {
  it('shows concise analysis categories without manuscript objective copy or duplicates', () => {
    const html = renderToStaticMarkup(<InsightBreakdown interpretations={interpretations} />)

    expect(html).toContain('<summary')
    expect(html).toContain('Analysis</summary>')
    const categories = [
      'Monthly sales and transactions',
      'Monthly sales value',
      'Annual purchased materials',
      'Monthly inventory movement',
      'Demand forecast',
    ]
    const renderedHeadings = html.match(/<h4 class="font-semibold text-slate-800">[^<]+<\/h4>/g) ?? []
    expect(renderedHeadings).toEqual(
      categories.map((category) => `<h4 class="font-semibold text-slate-800">${category}</h4>`),
    )
    expect(html.toLowerCase()).not.toContain('objective')
    expect(html).toContain('Monthly sales and transactions are available.')
    expect(html).toContain('Monthly sales value is available.')
    expect(html).toContain('Annual purchases are available.')
    expect(html).toContain('Fast- and slow-moving items are identified.')
    expect(html).toContain('Forecasts are based on historical demand.')
    expect(html).not.toContain('stock-policy effects')
    expect(html).not.toContain('This should not appear')
    expect(html).not.toContain('Most ordered products')
  })

  it('shows a neutral fallback when an interpretation is unavailable', () => {
    const html = renderToStaticMarkup(<InsightBreakdown interpretations={{}} />)
    expect(html).toContain('No interpretation is available.')
    expect(html.toLowerCase()).not.toContain('objective')
  })
})
