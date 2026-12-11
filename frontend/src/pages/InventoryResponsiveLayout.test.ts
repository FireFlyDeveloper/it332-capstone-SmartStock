import { describe, expect, it } from 'vitest';
import inventory from './Inventory.tsx?raw';

describe('inventory responsive toolbar layout', () => {
  it('stacks filter and action groups until the content can fit them side by side', () => {
    expect(inventory).toMatch(/<div className="flex flex-col xl:flex-row gap-4 justify-between">\s*\n\s*<div className="flex flex-col sm:flex-row gap-3">/);
  });

  it('labels acquisition references clearly and leaves missing costs unknown', () => {
    expect(inventory).toContain('>Reference Cost</th>');
    expect(inventory).toContain('Reference Cost (₱)');
    expect(inventory).toContain("product.costPrice === undefined || product.costPrice === null ? '—' : formatCurrency(product.costPrice)");
    expect(inventory).not.toContain('formatCurrency(product.costPrice ?? 0)');
  });
});
