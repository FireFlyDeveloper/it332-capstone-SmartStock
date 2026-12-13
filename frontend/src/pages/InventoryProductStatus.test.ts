import { describe, expect, it } from 'vitest';
import inventory from './Inventory.tsx?raw';

describe('Inventory product status', () => {
  it('defaults new products to active and removes the status selector', () => {
    expect(inventory).toMatch(/const emptyProductForm: ProductFormData = \{[\s\S]*?status: 'active',[\s\S]*?\};/);
    expect(inventory).not.toMatch(/<label className="label">Status<\/label>\s*<select\s+name="status"/);
    expect(inventory).toMatch(/status: form\.status/);
  });

  it('preserves the existing status when editing a product', () => {
    expect(inventory).toMatch(/status: product\.status/);
  });
});
