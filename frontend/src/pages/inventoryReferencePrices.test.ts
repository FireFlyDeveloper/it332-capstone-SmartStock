import { describe, expect, it } from 'vitest';
import inventory from './Inventory.tsx?raw';

describe('inventory reference price labels', () => {
  it('identifies catalog cost and selling price as reference values', () => {
    expect(inventory).toContain('Reference Cost');
    expect(inventory).toContain('Reference Selling Price');
    expect(inventory).toContain("product.costPrice === undefined ? '—'");
  });
});
