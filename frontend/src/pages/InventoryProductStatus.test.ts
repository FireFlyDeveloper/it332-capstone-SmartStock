import { describe, expect, it } from 'vitest';
import inventory from './Inventory.tsx?raw';
import { emptyProductForm, toProductPayload, type ProductFormData } from './inventoryProductForm';

const validForm: ProductFormData = {
  ...emptyProductForm,
  name: 'Clear Glass Panel',
  sku: 'GLASS-001',
  category: 'glass',
  unit: 'sheet',
  stock: '10',
  price: '125',
  threshold: '3',
  status: 'discontinued',
};

describe('inventory product status form', () => {
  it('defaults new products to active and forces active in the create payload', () => {
    expect(emptyProductForm.status).toBe('active');
    expect(toProductPayload(validForm, false, false).status).toBe('active');
  });

  it('preserves the selected status when editing a product', () => {
    expect(toProductPayload(validForm, false, true).status).toBe('discontinued');
  });

  it('renders the status selector only in the edit form', () => {
    expect(inventory).toMatch(/\{editingProduct && \(\s*<div className="col-span-2">\s*<label className="label">Status<\/label>\s*<select/);
  });
});
