import { describe, expect, it } from 'vitest'
import analytics from './Analytics.tsx?raw'

describe('Analytics forecast browsing', () => {
  it('uses automatic scrolling instead of a normal Load More estimates button', () => {
    expect(analytics).toContain('onScroll={handleForecastScroll}')
    expect(analytics).toContain('root: forecastScrollerRef.current')
    expect(analytics).toContain("typeof IntersectionObserver === 'undefined'")
    expect(analytics).not.toContain('Load more estimates')
    expect(analytics).not.toContain('Load More estimates')
  })

  it('opens the selected product graph from its row action', () => {
    expect(analytics).toContain('aria-label={`View forecast graph for ${item.name}`}')
    expect(analytics).toContain('setForecastGraphProductId(item.productId)')
    expect(analytics).toContain('<DemandForecastEvidence product={forecastGraphProduct}')
  })

  it('keeps SmartStock Insights concise instead of rendering a metric-by-metric breakdown', () => {
    expect(analytics).toContain('<h3 className="text-lg font-bold text-slate-900">SmartStock Insights</h3>')
    expect(analytics).toContain('simplifyInsightText(aiInsight.summary)')
    expect(analytics).toContain('aiInsight.recommendations.map')
    expect(analytics).toContain('aiInsight.risks.map')
    expect(analytics).not.toContain('<InsightBreakdown')
  })
})
