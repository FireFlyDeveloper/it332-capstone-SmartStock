import { describe, expect, it } from 'vitest'
import analytics from './Analytics.tsx?raw'
import api from '../api.ts?raw'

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

  it('keeps insufficient-history products visible with independent low-stock status', () => {
    expect(analytics).toContain('includeInsufficientHistory: true')
    expect(analytics).toContain('{forecast.map(item => <tr')
    expect(analytics).toContain('item.forecastQuantity === null')
    expect(analytics).toContain('item.currentStock <= item.reorderPoint')
    expect(analytics).toContain('forecastSummary?.insufficientHistory')
    expect(analytics).toContain('Needs {forecastMetadata?.minimumPositiveMonths ?? 3} months with sales')
    expect(analytics).toContain('>Low stock</span>')
    expect(api).toContain("params.set('includeInsufficientHistory', 'true')")
  })

  it('renders the manuscript-scoped Analysis dropdown', () => {
    expect(analytics).toContain('<InsightBreakdown interpretations={aiInsight.interpretations} />')
  })
})
