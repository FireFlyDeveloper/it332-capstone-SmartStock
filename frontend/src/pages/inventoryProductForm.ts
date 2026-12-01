import type { Product } from '../types';

export type ProductFormData = {
  name: string;
  sku: string;
  category: Product['category'] | '';
  unit: string;
  stock: string;
  price: string;
  costPrice: string;
  threshold: string;
  status: Product['status'] | '';
  description: string;
};

export const emptyProductForm: ProductFormData = {
  name: '',
  sku: '',
  category: '',
  unit: '',
  stock: '',
  price: '',
  costPrice: '',
  threshold: '',
  status: 'active',
  description: '',
};

export function toProductFormData(product: Product): ProductFormData {
  return {
    name: product.name,
    sku: product.sku,
    category: product.category,
    unit: product.unit,
    stock: String(product.stock),
    price: String(product.price),
    costPrice: product.costPrice === undefined ? '' : String(product.costPrice),
    threshold: String(product.threshold),
    status: product.status,
    description: product.description ?? '',
  };
}

export function toProductPayload(
  form: ProductFormData,
  includeCostPrice: boolean,
  isEditing: boolean,
): Omit<Product, 'id'> {
  const status = isEditing ? form.status : 'active';
  const numericValues = [form.stock, form.price, form.threshold, ...(includeCostPrice ? [form.costPrice] : [])];
  if (!form.name.trim() || !form.sku.trim() || !form.category || !form.unit.trim() || !status ||
      numericValues.some((value) => value.trim() === '' || !Number.isFinite(Number(value)) || Number(value) < 0)) {
    throw new Error('Complete all required product fields with valid values.');
  }

  return {
    name: form.name.trim(),
    sku: form.sku.trim(),
    category: form.category,
    unit: form.unit.trim(),
    stock: Number(form.stock),
    price: Number(form.price),
    ...(includeCostPrice ? { costPrice: Number(form.costPrice) } : {}),
    threshold: Number(form.threshold),
    status,
    description: form.description.trim(),
  };
}
