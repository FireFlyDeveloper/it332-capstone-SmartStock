import { describe, expect, it } from 'vitest';
import analytics from './Analytics.tsx?raw';

describe('movement availability context', () => {
  it('shows current stock and restock status beside movement speed with a historical-data caveat', () => {
    expect(analytics).toContain('Current stock / restock point');
    expect(analytics).toContain('Current availability');
    expect(analytics).toContain('low current stock can constrain observed movement');
    expect(analytics).toContain('historical stockout periods are not inferred');
    expect(analytics).toContain('Current availability is not a historical stockout adjustment.');
  });
});
