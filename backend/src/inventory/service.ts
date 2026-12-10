/**
 * Inventory service — validation and Product-shaped business logic.
 *
 * Author: Luraine Villaranda
 * Last touched: 2026-07-07
 */

import { isDbSyncActive } from '../db/syncState.js';
import { isForecastUnitKind, getStandardForecastUnitKind, resolveForecastUnitKind } from './unitKind.js';
import { listProductsPageDb } from '../db/postgresStore.js';
import { sendNotificationEvent } from '../notifications/webhook.js';
import {
  createProduct,
  deleteProduct,
  findProductById,
  listLowStockProducts,
  listProductMovements,
  listProducts,
  recordInboundStock,
  recordOutboundStock,
  updateProduct,
  type Product,
  type ProductCategory,
  type ProductCreateInput,
  type ProductStatus,
  type ProductUpdateInput,
  type StockMovement,
  type StockMovementInput,
} from './store.js';

type ServiceResult<T> = { ok: true; data: T } | { ok: false; status: 400 | 404 | 409 | 503; error: string };

interface ProductFilters {
  q?: string;
  status?: ProductStatus;
  category?: ProductCategory;
}

function readString(value: unknown, field: string, required = true): ServiceResult<string | undefined> {
  if (value === undefined || value === null) {
    return required ? { ok: false, status: 400, error: `${field} is required` } : { ok: true, data: undefined };
  }
  if (typeof value !== 'string' || value.trim().length === 0) {
    return { ok: false, status: 400, error: `${field} must be a non-empty string` };
  }
  return { ok: true, data: value.trim() };
}

function readOptionalText(value: unknown, field: string): ServiceResult<string | undefined> {
  if (value === undefined || value === null) return { ok: true, data: undefined };
  if (typeof value !== 'string') {
    return { ok: false, status: 400, error: `${field} must be a string` };
  }
  return { ok: true, data: value.trim() };
}

function readNumber(value: unknown, field: string, required = true): ServiceResult<number | undefined> {
  if (value === undefined || value === null) {
    return required ? { ok: false, status: 400, error: `${field} is required` } : { ok: true, data: undefined };
  }
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    return { ok: false, status: 400, error: `${field} must be a non-negative number` };
  }
  return { ok: true, data: value };
}

function readPositiveNumber(value: unknown, field: string): ServiceResult<number> {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    return { ok: false, status: 400, error: `${field} must be greater than zero` };
  }
  return { ok: true, data: value };
}

function readCategory(value: unknown, required = true): ServiceResult<ProductCategory | undefined> {
  const parsed = readString(value, 'category', required);
  if (!parsed.ok || parsed.data === undefined) return parsed as ServiceResult<ProductCategory | undefined>;
  if (parsed.data !== 'glass' && parsed.data !== 'aluminum' && parsed.data !== 'accessory') {
    return { ok: false, status: 400, error: 'category must be glass, aluminum, or accessory' };
  }
  return { ok: true, data: parsed.data };
}

function readStatus(value: unknown, required = true): ServiceResult<ProductStatus | undefined> {
  const parsed = readString(value, 'status', required);
  if (!parsed.ok || parsed.data === undefined) return parsed as ServiceResult<ProductStatus | undefined>;
  if (parsed.data !== 'active' && parsed.data !== 'discontinued') {
    return { ok: false, status: 400, error: 'status must be active or discontinued' };
  }
  return { ok: true, data: parsed.data };
}

function readUnitKind(value: unknown): ServiceResult<'discrete' | 'continuous' | undefined> {
  if (value === undefined) return { ok: true, data: undefined };
  if (!isForecastUnitKind(value)) return { ok: false, status: 400, error: 'unitKind must be discrete or continuous' };
  return { ok: true, data: value };
}

function parseCreate(body: unknown): ServiceResult<ProductCreateInput> {
  if (typeof body !== 'object' || body === null) return { ok: false, status: 400, error: 'invalid body' };
  const input = body as Record<string, unknown>;
  const sku = readString(input.sku, 'sku');
  if (!sku.ok) return sku;
  const name = readString(input.name, 'name');
  if (!name.ok) return name;
  const category = readCategory(input.category);
  if (!category.ok) return category;
  const unit = readString(input.unit, 'unit');
  if (!unit.ok) return unit;
  const explicitUnitKind = readUnitKind(input.unitKind);
  if (!explicitUnitKind.ok) return explicitUnitKind;
  const stock = readNumber(input.stock, 'stock');
  if (!stock.ok) return stock;
  const price = readNumber(input.price, 'price');
  if (!price.ok) return price;
  const costPrice = readNumber(input.costPrice, 'costPrice');
  if (!costPrice.ok) return costPrice;
  const threshold = readNumber(input.threshold, 'threshold');
  if (!threshold.ok) return threshold;
  const status = readStatus(input.status, false);
  if (!status.ok) return status;
  const description = readOptionalText(input.description, 'description');
  if (!description.ok) return description;

  if (
    sku.data === undefined ||
    name.data === undefined ||
    category.data === undefined ||
    unit.data === undefined ||
    stock.data === undefined ||
    price.data === undefined ||
    costPrice.data === undefined ||
    threshold.data === undefined
  ) {
    return { ok: false, status: 400, error: 'missing required product fields' };
  }
  const standardUnitKind = getStandardForecastUnitKind(unit.data);
  if (standardUnitKind && explicitUnitKind.data && standardUnitKind !== explicitUnitKind.data) {
    return { ok: false, status: 400, error: `unit ${unit.data} has a fixed ${standardUnitKind} forecast mapping` };
  }
  const resolvedUnitKind = resolveForecastUnitKind(unit.data, explicitUnitKind.data);
  if (!resolvedUnitKind) {
    return { ok: false, status: 400, error: 'unitKind is required for nonstandard units; choose discrete or continuous' };
  }

  return {
    ok: true,
    data: {
      sku: sku.data,
      name: name.data,
      category: category.data,
      unit: unit.data,
      unitKind: resolvedUnitKind,
      stock: stock.data,
      price: price.data,
      costPrice: costPrice.data,
      threshold: threshold.data,
      status: status.data,
      description: description.data,
    },
  };
}

function parseUpdate(body: unknown): ServiceResult<ProductUpdateInput> {
  if (typeof body !== 'object' || body === null) return { ok: false, status: 400, error: 'invalid body' };
  const input = body as Record<string, unknown>;
  const data: ProductUpdateInput = {};

  for (const field of ['sku', 'name', 'unit', 'description'] as const) {
    if (field in input) {
      const parsed = field === 'description'
        ? readOptionalText(input[field], field)
        : readString(input[field], field, false);
      if (!parsed.ok) return parsed;
      data[field] = parsed.data;
    }
  }

  if ('category' in input) {
    const parsed = readCategory(input.category, false);
    if (!parsed.ok) return parsed;
    data.category = parsed.data;
  }

  if ('status' in input) {
    const parsed = readStatus(input.status, false);
    if (!parsed.ok) return parsed;
    data.status = parsed.data;
  }

  for (const field of ['stock', 'price', 'costPrice', 'threshold'] as const) {
    if (field in input) {
      const parsed = readNumber(input[field], field, false);
      if (!parsed.ok) return parsed;
      data[field] = parsed.data;
    }
  }

  if ('unitKind' in input) {
    const parsed = readUnitKind(input.unitKind);
    if (!parsed.ok) return parsed;
    data.unitKind = parsed.data;
  }

  if (Object.keys(data).length === 0) return { ok: false, status: 400, error: 'no fields to update' };
  return { ok: true, data };
}

function parseDate(value: unknown): ServiceResult<string | undefined> {
  if (value === undefined || value === null) return { ok: true, data: undefined };
  if (typeof value !== 'string' || Number.isNaN(Date.parse(value))) {
    return { ok: false, status: 400, error: 'occurredAt must be a valid date' };
  }
  return { ok: true, data: new Date(value).toISOString() };
}

function parseStockMovement(body: unknown, type: 'inbound' | 'outbound'): ServiceResult<StockMovementInput> {
  if (typeof body !== 'object' || body === null) return { ok: false, status: 400, error: 'invalid body' };
  const input = body as Record<string, unknown>;
  const quantity = readPositiveNumber(input.quantity, 'quantity');
  if (!quantity.ok) return quantity;
  const referenceNo = readString(input.referenceNo, 'referenceNo');
  if (!referenceNo.ok) return referenceNo;
  const occurredAt = parseDate(input.occurredAt);
  if (!occurredAt.ok) return occurredAt;
  const createdBy = readString(input.createdBy, 'createdBy', false);
  if (!createdBy.ok) return createdBy;
  const supplier = readString(input.supplier, 'supplier', type === 'inbound');
  if (!supplier.ok) return supplier;
  let unitCost: number | undefined;
  if (input.unitCost !== undefined) {
    const parsedUnitCost = readNumber(input.unitCost, 'unitCost');
    if (!parsedUnitCost.ok) return parsedUnitCost;
    if (type !== 'inbound') return { ok: false, status: 400, error: 'unitCost is only valid for inbound movements' };
    unitCost = parsedUnitCost.data;
  }

  if (referenceNo.data === undefined) return { ok: false, status: 400, error: 'referenceNo is required' };
  return {
    ok: true,
    data: {
      quantity: quantity.data,
      unitCost,
      referenceNo: referenceNo.data,
      supplier: supplier.data,
      occurredAt: occurredAt.data,
      createdBy: createdBy.data,
    },
  };
}

export function buildInventoryInsightSummary(products: Product[]) {
  const categoryValues = new Map<string, number>();
  for (const product of products) categoryValues.set(product.category, (categoryValues.get(product.category) ?? 0) + product.stock * product.price);
  const active = products.filter((product) => product.status === 'active');
  const activeAlertCounts = {
    outOfStock: active.filter((product) => product.stock <= 0).length,
    critical: active.filter((product) => product.stock > 0 && product.stock <= product.threshold * 0.5).length,
    low: active.filter((product) => product.stock > product.threshold * 0.5 && product.stock <= product.threshold).length,
  };
  const totalInventoryValue = products.reduce((total, product) => total + product.stock * product.price, 0);
  return {
    productCount: products.length, activeProductCount: active.length, totalInventoryValue,
    healthyStockCount: products.filter((product) => product.stock > product.threshold).length,
    lowStockStatusCount: products.filter((product) => product.stock > 0 && product.stock > product.threshold * 0.5 && product.stock <= product.threshold).length,
    criticalStockCount: products.filter((product) => product.stock > 0 && product.stock <= product.threshold * 0.5).length,
    outOfStockCount: products.filter((product) => product.stock <= 0).length,
    lowStockCount: products.filter((product) => product.stock <= product.threshold).length,
    activeLowStockCount: active.filter((product) => product.stock <= product.threshold).length,
    activeThresholdStockCount: active.filter((product) => product.stock <= product.threshold).length,
    categoryValues: [...categoryValues].map(([category, listedPriceValue]) => ({ category, listedPriceValue })),
    glassInventoryValue: categoryValues.get('glass') ?? 0, aluminumInventoryValue: categoryValues.get('aluminum') ?? 0,
    activeAlertCounts,
    activeOutOfStockCount: activeAlertCounts.outOfStock, activeCriticalStockCount: activeAlertCounts.critical,
    activeLowAlertCount: activeAlertCounts.low,
  };
}

export function listProductRecords(filters: ProductFilters = {}): Product[] {
  const q = filters.q?.trim().toLowerCase();
  return listProducts().filter((product) => {
    if (filters.status && product.status !== filters.status) return false;
    if (filters.category && product.category !== filters.category) return false;
    if (!q) return true;
    return [product.sku, product.name, product.category, product.description]
      .filter(Boolean)
      .some((value) => value!.toLowerCase().includes(q));
  });
}

export interface ProductPageInput {
  limit: number;
  category: 'all' | ProductCategory;
  stock: 'all' | 'low' | 'healthy';
  searchTokens: string[];
  cursorName: string | null;
  cursorId: string | null;
}

export async function listProductPageRecords(input: ProductPageInput) {
  if (isDbSyncActive()) {
    const page = await listProductsPageDb(input);
    if (!page) throw new Error('Database unavailable');
    return page;
  }

  const products = listProducts();
  const searchable = (product: Product) => [product.id, product.sku, product.name, product.category, product.unit, product.description]
    .filter(Boolean).join(' ').toLowerCase();
  const filtered = products.filter((product) => {
    if (input.category !== 'all' && product.category !== input.category) return false;
    if (input.stock === 'low' && product.stock > product.threshold) return false;
    if (input.stock === 'healthy' && product.stock <= product.threshold) return false;
    const text = searchable(product);
    return input.searchTokens.every((token) => text.includes(token));
  }).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const afterCursor = input.cursorName === null
    ? filtered
    : filtered.filter((product) => product.name > input.cursorName!
      || (product.name === input.cursorName && product.id > (input.cursorId ?? '')));
  const lookahead = afterCursor.slice(0, input.limit + 1);
  const items = lookahead.slice(0, input.limit);
  const hasMore = lookahead.length > input.limit;
  const lastVisible = items[items.length - 1];
  return {
    items,
    totalCount: filtered.length,
    totalProducts: products.length,
    glassCount: products.filter((product) => product.category === 'glass').length,
    aluminumCount: products.filter((product) => product.category === 'aluminum').length,
    lowStockCount: products.filter((product) => product.stock <= product.threshold).length,
    outOfStockCount: products.filter((product) => product.stock <= 0).length,
    totalInventoryValue: products.reduce((total, product) => total + product.stock * product.price, 0),
    glassInventoryValue: products.filter((product) => product.category === 'glass').reduce((total, product) => total + product.stock * product.price, 0),
    aluminumInventoryValue: products.filter((product) => product.category === 'aluminum').reduce((total, product) => total + product.stock * product.price, 0),
    accessoryInventoryValue: products.filter((product) => product.category === 'accessory').reduce((total, product) => total + product.stock * product.price, 0),
    activeProductCount: products.filter((product) => product.status === 'active').length,
    activeGlassCount: products.filter((product) => product.status === 'active' && product.category === 'glass').length,
    activeAluminumCount: products.filter((product) => product.status === 'active' && product.category === 'aluminum').length,
    activeAccessoryCount: products.filter((product) => product.status === 'active' && product.category === 'accessory').length,
    activeLowStockCount: products.filter((product) => product.status === 'active' && product.stock <= product.threshold).length,
    healthyStockCount: products.filter((product) => product.stock > product.threshold).length,
    lowStockStatusCount: products.filter((product) => product.stock > 0 && product.stock > product.threshold * 0.5 && product.stock <= product.threshold).length,
    criticalStockCount: products.filter((product) => product.stock > 0 && product.stock <= product.threshold * 0.5).length,
    stockAlertProducts: (() => {
      const orderedProducts = [...products].sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
      const summarize = (product: Product | undefined) => product ? ({ id: product.id, name: product.name, stock: product.stock, unit: product.unit, threshold: product.threshold }) : null;
      const activeProducts = orderedProducts.filter((product) => product.status === 'active');
      return {
        outOfStock: summarize(activeProducts.find((product) => product.stock <= 0)),
        critical: summarize(activeProducts.find((product) => product.stock > 0 && product.stock <= product.threshold * 0.5)),
        low: summarize(activeProducts.find((product) => product.stock > product.threshold * 0.5 && product.stock <= product.threshold)),
      };
    })(),
    hasMore,
    nextCursor: hasMore && lastVisible ? { name: lastVisible.name, id: lastVisible.id } : null,
  };
}

export function getProductRecord(id: string): ServiceResult<Product> {
  const item = findProductById(id);
  return item ? { ok: true, data: item } : { ok: false, status: 404, error: 'product not found' };
}

export async function addProductRecord(body: unknown): Promise<ServiceResult<Product>> {
  const parsed = parseCreate(body);
  if (!parsed.ok) return parsed;
  try {
    return { ok: true, data: await createProduct(parsed.data) };
  } catch (error) {
    const code = typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code: unknown }).code)
      : undefined;
    if ((error instanceof Error && error.message === 'sku already exists') || code === '23505') {
      return { ok: false, status: 409, error: 'sku already exists' };
    }
    console.error('[inventory/service] product create failed:', error);
    return { ok: false, status: 503, error: 'product could not be saved; please try again' };
  }
}

export async function editProductRecord(id: string, body: unknown): Promise<ServiceResult<Product>> {
  const parsed = parseUpdate(body);
  if (!parsed.ok) return parsed;
  const current = findProductById(id);
  if (!current) return { ok: false, status: 404, error: 'product not found' };
  const nextUnit = parsed.data.unit ?? current.unit;
  const explicitUnitKind = parsed.data.unitKind ?? (parsed.data.unit === undefined ? current.unitKind : undefined);
  const standardUnitKind = getStandardForecastUnitKind(nextUnit);
  if (standardUnitKind && explicitUnitKind && standardUnitKind !== explicitUnitKind) {
    return { ok: false, status: 400, error: `unit ${nextUnit} has a fixed ${standardUnitKind} forecast mapping` };
  }
  const resolvedUnitKind = resolveForecastUnitKind(nextUnit, explicitUnitKind);
  if ((parsed.data.unit !== undefined || parsed.data.unitKind !== undefined) && !resolvedUnitKind) {
    return { ok: false, status: 400, error: 'unitKind is required for nonstandard units; choose discrete or continuous' };
  }
  if (resolvedUnitKind) parsed.data.unitKind = resolvedUnitKind;
  try {
    const item = await updateProduct(id, parsed.data);
    return item ? { ok: true, data: item } : { ok: false, status: 404, error: 'product not found' };
  } catch (error) {
    const code = typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code: unknown }).code)
      : undefined;
    if ((error instanceof Error && error.message === 'sku already exists') || code === '23505') {
      return { ok: false, status: 409, error: 'sku already exists' };
    }
    console.error('[inventory/service] product update failed:', error);
    return { ok: false, status: 503, error: 'product could not be saved; please try again' };
  }
}

export async function removeProductRecord(id: string): Promise<ServiceResult<{ ok: true }>> {
  try {
    return await deleteProduct(id)
      ? { ok: true, data: { ok: true } }
      : { ok: false, status: 404, error: 'product not found' };
  } catch (error) {
    console.error('[inventory/service] product deletion failed:', error);
    return { ok: false, status: 503, error: 'product could not be deleted; please try again' };
  }
}

export async function addInboundStockRecord(id: string, body: unknown): Promise<ServiceResult<{ product: Product; movement: StockMovement }>> {
  const parsed = parseStockMovement(body, 'inbound');
  if (!parsed.ok) return parsed;
  try {
    const result = await recordInboundStock(id, parsed.data);
    if (result && result.product.stock <= result.product.threshold) {
      void sendNotificationEvent({
        type: 'inventory.low_stock',
        occurredAt: new Date().toISOString(),
        data: {
          productId: result.product.id,
          sku: result.product.sku,
          name: result.product.name,
          stock: result.product.stock,
          threshold: result.product.threshold,
          movementId: result.movement.id,
          movementType: result.movement.type,
        },
      }).catch((error) => {
        const message = error instanceof Error ? error.message : 'unknown notification error';
        console.warn(`[notifications] low-stock event failed: ${message}`);
      });
    }
    return result ? { ok: true, data: result } : { ok: false, status: 404, error: 'product not found' };
  } catch (error) {
    const code = typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code: unknown }).code)
      : undefined;
    if ((error instanceof Error && error.message === 'referenceNo already exists') || code === '23505') {
      return { ok: false, status: 409, error: 'referenceNo already exists' };
    }
    console.error('[inventory/service] inbound stock save failed:', error);
    return { ok: false, status: 503, error: 'inbound stock could not be saved; please try again' };
  }
}

export async function addOutboundStockRecord(id: string, body: unknown): Promise<ServiceResult<{ product: Product; movement: StockMovement }>> {
  const parsed = parseStockMovement(body, 'outbound');
  if (!parsed.ok) return parsed;
  try {
    const result = await recordOutboundStock(id, parsed.data);
    if (result && result.product.stock <= result.product.threshold) {
      void sendNotificationEvent({
        type: 'inventory.low_stock',
        occurredAt: new Date().toISOString(),
        data: {
          productId: result.product.id,
          sku: result.product.sku,
          name: result.product.name,
          stock: result.product.stock,
          threshold: result.product.threshold,
          movementId: result.movement.id,
          movementType: result.movement.type,
        },
      }).catch((error) => {
        const message = error instanceof Error ? error.message : 'unknown notification error';
        console.warn(`[notifications] low-stock event failed: ${message}`);
      });
    }
    return result ? { ok: true, data: result } : { ok: false, status: 404, error: 'product not found' };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'stock movement conflict';
    const code = typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code: unknown }).code)
      : undefined;
    if (message === 'insufficient stock') return { ok: false, status: 400, error: message };
    if (message === 'referenceNo already exists' || code === '23505') {
      return { ok: false, status: 409, error: 'referenceNo already exists' };
    }
    console.error('[inventory/service] outbound stock save failed:', error);
    return { ok: false, status: 503, error: 'outbound stock could not be saved; please try again' };
  }
}

export function getProductMovementRecords(id: string): ServiceResult<StockMovement[]> {
  const movements = listProductMovements(id);
  return movements ? { ok: true, data: movements } : { ok: false, status: 404, error: 'product not found' };
}

export function listLowStockProductRecords(): Product[] {
  return listLowStockProducts();
}
