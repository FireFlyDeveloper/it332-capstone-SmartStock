/**
 * Analytics pure functions — deterministic reporting metrics.
 *
 * Author: FireFlyDeveloper
 * Last touched: 2026-07-17
 */

import type { Order } from '../orders/store.js';
import type { Product, StockMovement } from '../inventory/store.js';
import { resolveForecastUnitKind, type ForecastUnitKind } from '../inventory/unitKind.js';

export interface MonthlySalesTrendRow {
  month: string;
  transactionCount: number;
  grossSales: number;
}

export interface DashboardMonthlySalesTrendRow {
  month: string;
  transactionCount: number;
  cancelledTransactionCount: number;
  nonCancelledTransactionCount: number;
  grossOrderValue: number;
  grossSales: number;
}

export type DashboardSalesRange = '6M' | '1Y' | 'ALL';

export interface ProductPriceComparisonRow {
  productId: string;
  name: string;
  category: string;
  unit: string;
  quantitySold: number;
  averageSellingUnitPrice: number;
  actualSellingRevenue: number;
  currentListedUnitPrice: number | null;
  currentListedValue: number | null;
  listedPriceDifference: number | null;
}

export interface AnalyticsOrderSummary {
  totalOrderCount: number;
  averageOrderValue: number;
  topSellingItems: Array<{ productId: string; name: string; quantity: number; category: string }>;
  mostOrderedItems: Array<{ name: string; category: string; stock: number; unitsOrdered: number; status: string }>;
  leastOrderedItems: Array<{ name: string; category: string; stock: number; unitsOrdered: number; status: string }>;
  orderedQuantities: Record<string, number>;
  priceComparisonByProduct: ProductPriceComparisonRow[];
  salesTrendData: Array<{
    month: string;
    sales: number;
    orders: number;
    grossOrderValue: number;
    grossSales: number;
    cancelledOrders: number;
    nonCancelledOrders: number;
  }>;
  deliveryDateMonthlySeries: {
    months: Array<{ month: string; orderCount: number; grossSales: number }>;
    omittedMonthCount: number;
    omittedBefore: string | null;
    omittedAfter: string | null;
  };
  aiProductRankings: {
    allTime: InsightProductUnitRanking[];
    allTimeFewest: InsightProductUnitRanking[];
    selectedRange: InsightProductUnitRanking[];
    omittedUnitGroups: { allTime: number; allTimeFewest: number; selectedRange: number };
  };
}

export interface InsightProductUnitRanking {
  unit: string;
  items: Array<{ name: string; category: string; quantity: number; stock: number; unit: string; status: string }>;
}

export function buildDeliveryDateMonthlySeries(orders: Order[], fromDate?: string, toDate?: string, now = new Date()) {
  const filtered = orders.filter((order) => order.isSimulated !== true && (!fromDate || order.deliveryDate >= fromDate) && (!toDate || order.deliveryDate <= toDate));
  const monthCounts = new Map<string, { month: string; orderCount: number; grossSales: number }>();
  for (const order of filtered) {
    if (!order.deliveryDate) continue;
    const month = order.deliveryDate.slice(0, 7);
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) continue;
    const row = monthCounts.get(month) ?? { month, orderCount: 0, grossSales: 0 };
    row.orderCount += 1;
    if (order.orderStatus !== 'cancelled') row.grossSales += order.total;
    monthCounts.set(month, row);
  }
  if (!monthCounts.size && !fromDate && !toDate) return { months: [], omittedMonthCount: 0, omittedBefore: null, omittedAfter: null };
  const observedMonths = [...monthCounts.keys()].sort();
  const startMonth = fromDate?.slice(0, 7) ?? observedMonths[0] ?? toDate!.slice(0, 7);
  const endMonth = toDate?.slice(0, 7) ?? observedMonths.at(-1) ?? (fromDate ? now.toISOString().slice(0, 7) : startMonth);
  const toOrdinal = (month: string) => Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1;
  const fromOrdinal = (ordinal: number) => `${Math.floor(ordinal / 12).toString().padStart(4, '0')}-${String(ordinal % 12 + 1).padStart(2, '0')}`;
  const start = toOrdinal(startMonth);
  const end = toOrdinal(endMonth);
  if (start > end) return { months: [], omittedMonthCount: 0, omittedBefore: null, omittedAfter: null };
  const totalMonths = end - start + 1;
  const omittedMonthCount = Math.max(0, totalMonths - 12);
  const visibleStart = Math.max(start, end - 11);
  const visibleMonths = Array.from({ length: end - visibleStart + 1 }, (_, index) => fromOrdinal(visibleStart + index));
  return {
    months: visibleMonths.map((month) => monthCounts.get(month) ?? { month, orderCount: 0, grossSales: 0 }),
    omittedMonthCount,
    omittedBefore: omittedMonthCount ? startMonth : null,
    omittedAfter: null,
  };
}

export function buildInsightProductRankings(orders: Order[], products: Product[], fromDate?: string, toDate?: string) {
  const realOrders = orders.filter((order) => order.isSimulated !== true);
  const build = (selected: Order[], direction: 'asc' | 'desc' = 'desc', includeZero = false) => {
    const quantities = new Map<string, number>();
    for (const order of selected) {
      if (order.orderStatus === 'cancelled') continue;
      for (const line of order.items) quantities.set(line.productId, (quantities.get(line.productId) ?? 0) + line.quantity);
    }
    const units = new Map<string, Array<{ productId: string; item: InsightProductUnitRanking['items'][number] }>>();
    for (const product of products) {
      const quantity = quantities.get(product.id) ?? 0;
      if (!includeZero && !quantity) continue;
      const unit = product.unit?.trim() || 'unknown';
      const items = units.get(unit) ?? [];
      items.push({ productId: product.id, item: { name: product.name, category: product.category, quantity, stock: product.stock,
        unit, status: product.stock <= 0 ? 'out_of_stock' : product.stock <= product.threshold * 0.5 ? 'critical' : product.stock <= product.threshold ? 'low' : 'healthy' } });
      units.set(unit, items);
    }
    const compareText = (left: string, right: string) => left < right ? -1 : left > right ? 1 : 0;
    const orderedUnits = [...units.entries()].sort(([left], [right]) => compareText(left, right));
    return {
      rows: orderedUnits.slice(0, 5).map(([unit, items]) => ({
        unit,
        items: items.sort((a, b) => (direction === 'desc' ? b.item.quantity - a.item.quantity : a.item.quantity - b.item.quantity)
          || compareText(a.item.name, b.item.name) || compareText(a.productId, b.productId)).slice(0, 5).map(({ item }) => item),
      })),
      omittedUnitGroups: Math.max(0, orderedUnits.length - 5),
    };
  };
  const allTime = build(realOrders);
  const allTimeFewest = build(realOrders, 'asc', true);
  const selectedRange = build(realOrders.filter((order) => (!fromDate || order.deliveryDate >= fromDate) && (!toDate || order.deliveryDate <= toDate)));
  return {
    allTime: allTime.rows,
    allTimeFewest: allTimeFewest.rows,
    selectedRange: selectedRange.rows,
    omittedUnitGroups: { allTime: allTime.omittedUnitGroups, allTimeFewest: allTimeFewest.omittedUnitGroups, selectedRange: selectedRange.omittedUnitGroups },
  };
}

export interface YtdInboundPurchaseAggregateRow {
  category: string; transactionCount: number; totalQuantity: number; totalCost: number;
  pricedReceipts: number; unpricedReceipts: number; pricedQuantity: number; unpricedQuantity: number;
}

export function buildYtdInboundPurchaseSummary(movements: StockMovement[], products: Product[], now = new Date()) {
  const year = now.getUTCFullYear();
  const end = now.getTime();
  const productById = new Map(products.map((product) => [product.id, product]));
  const category = new Map<string, YtdInboundPurchaseAggregateRow>();
  const categoryUnit = new Map<string, YtdInboundPurchaseAggregateRow & { unit: string }>();
  for (const movement of movements) {
    const timestamp = Date.parse(movement.occurredAt);
    if (movement.type !== 'inbound' || !Number.isFinite(timestamp) || timestamp < Date.UTC(year, 0, 1) || timestamp > end) continue;
    const product = productById.get(movement.productId);
    const categoryName = product?.category ?? 'unknown';
    const unit = product?.unit?.trim() || 'unknown';
    const apply = (row: YtdInboundPurchaseAggregateRow) => {
      row.transactionCount += 1; row.totalQuantity += movement.quantity;
      if (movement.unitCost === undefined) { row.unpricedReceipts += 1; row.unpricedQuantity += movement.quantity; }
      else { row.pricedReceipts += 1; row.pricedQuantity += movement.quantity; row.totalCost += movement.quantity * movement.unitCost; }
    };
    const cat = category.get(categoryName) ?? { category: categoryName, transactionCount: 0, totalQuantity: 0, totalCost: 0, pricedReceipts: 0, unpricedReceipts: 0, pricedQuantity: 0, unpricedQuantity: 0 };
    apply(cat); category.set(categoryName, cat);
    const key = `${categoryName}\u0000${unit}`;
    const cu = categoryUnit.get(key) ?? { ...cat, category: categoryName, unit, transactionCount: 0, totalQuantity: 0, totalCost: 0, pricedReceipts: 0, unpricedReceipts: 0, pricedQuantity: 0, unpricedQuantity: 0 };
    apply(cu); categoryUnit.set(key, cu);
  }
  const sort = <T extends { category: string }>(rows: T[]) => rows.sort((a, b) => a.category.localeCompare(b.category));
  return { year, categories: sort([...category.values()]), categoryUnits: sort([...categoryUnit.values()]).sort((a, b) => a.category.localeCompare(b.category) || a.unit.localeCompare(b.unit)) };
}

function monthOrdinal(month: string): number {
  return Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1;
}

function monthFromOrdinal(ordinal: number): string {
  return `${Math.floor(ordinal / 12).toString().padStart(4, '0')}-${String(ordinal % 12 + 1).padStart(2, '0')}`;
}

export function buildProductPriceComparison(orders: Order[], products: Product[]): ProductPriceComparisonRow[] {
  const productById = new Map(products.map((product) => [product.id, product]));
  const totals = new Map<string, {
    productId: string;
    name: string;
    category: string;
    unit: string;
    quantitySold: number;
    actualSellingRevenue: number;
    currentListedUnitPrice: number | null;
  }>();

  for (const order of orders) {
    if (order.isSimulated === true || order.orderStatus !== 'delivered') continue;
    for (const line of order.items) {
      const product = productById.get(line.productId);
      const row = totals.get(line.productId) ?? {
        productId: line.productId,
        name: product?.name ?? line.name,
        category: product?.category ?? 'Unclassified',
        unit: product?.unit?.trim() || 'unknown',
        quantitySold: 0,
        actualSellingRevenue: 0,
        currentListedUnitPrice: product?.price ?? null,
      };
      row.quantitySold += line.quantity;
      row.actualSellingRevenue += line.quantity * line.unitPrice;
      totals.set(line.productId, row);
    }
  }

  return [...totals.values()].map((row) => {
    const actualSellingRevenue = roundTwo(row.actualSellingRevenue);
    const currentListedValue = row.currentListedUnitPrice === null
      ? null
      : roundTwo(row.quantitySold * row.currentListedUnitPrice);
    return {
      ...row,
      averageSellingUnitPrice: row.quantitySold > 0 ? roundTwo(row.actualSellingRevenue / row.quantitySold) : 0,
      actualSellingRevenue,
      currentListedValue,
      listedPriceDifference: currentListedValue === null ? null : roundTwo(currentListedValue - actualSellingRevenue),
    };
  }).sort((left, right) => right.actualSellingRevenue - left.actualSellingRevenue
    || (left.productId < right.productId ? -1 : left.productId > right.productId ? 1 : 0));
}

export function buildAnalyticsOrderSummary(
  orders: Order[], products: Product[], fromDate?: string, toDate?: string, now = new Date(),
): AnalyticsOrderSummary {
  const filtered = orders.filter((order) => order.isSimulated !== true && (!fromDate || order.deliveryDate >= fromDate) && (!toDate || order.deliveryDate <= toDate));
  const productById = new Map(products.map((product) => [product.id, product]));
  const rangedQuantities = new Map<string, { productId: string; name: string; quantity: number; category: string }>();
  const orderedQuantities: Record<string, number> = {};
  const countsByProduct = new Map<string, number>();
  let nonCancelledTotal = 0;
  let nonCancelledCount = 0;

  for (const order of filtered) {
    if (order.orderStatus !== 'cancelled') {
      nonCancelledTotal += order.total;
      nonCancelledCount += 1;
    }
    for (const line of order.items) {
      if (order.orderStatus === 'cancelled') continue;
      orderedQuantities[line.productId] = (orderedQuantities[line.productId] ?? 0) + line.quantity;
      const product = productById.get(line.productId);
      const current = rangedQuantities.get(line.productId) ?? {
        productId: line.productId,
        name: line.name,
        quantity: 0,
        category: product?.category ?? 'Unclassified',
      };
      current.quantity += line.quantity;
      rangedQuantities.set(line.productId, current);
    }
  }

  for (const order of orders) {
    if (order.isSimulated === true || order.orderStatus === 'cancelled') continue;
    for (const line of order.items) countsByProduct.set(line.productId, (countsByProduct.get(line.productId) ?? 0) + line.quantity);
  }

  const topSellingItems = [...rangedQuantities.values()]
    .sort((left, right) => right.quantity - left.quantity || left.productId.localeCompare(right.productId))
    .slice(0, 5);
  const rankings = products.map((product) => ({
    name: product.name,
    category: product.category,
    stock: product.stock,
    unitsOrdered: countsByProduct.get(product.id) ?? 0,
    status: product.stock <= 0 ? 'out_of_stock' : product.stock <= product.threshold * 0.5 ? 'critical' : product.stock <= product.threshold ? 'low' : 'healthy',
  }));
  const mostOrderedItems = [...rankings].filter((product) => product.unitsOrdered > 0)
    .sort((left, right) => right.unitsOrdered - left.unitsOrdered || left.name.localeCompare(right.name)).slice(0, 5);
  const leastOrderedItems = [...rankings]
    .sort((left, right) => left.unitsOrdered - right.unitsOrdered || left.name.localeCompare(right.name)).slice(0, 5);

  const trendBuckets = new Map<string, AnalyticsOrderSummary['salesTrendData'][number]>();
  for (const order of filtered) {
    const month = order.deliveryDate.slice(0, 7);
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) continue;
    const bucket = trendBuckets.get(month) ?? {
      month,
      sales: 0,
      orders: 0,
      grossOrderValue: 0,
      grossSales: 0,
      cancelledOrders: 0,
      nonCancelledOrders: 0,
    };
    if (order.orderStatus === 'cancelled') bucket.cancelledOrders += 1;
    else {
      bucket.nonCancelledOrders += 1;
      bucket.sales += order.total;
      bucket.grossOrderValue += order.total;
    }
    if (order.orderStatus === 'delivered') bucket.grossSales += order.total;
    bucket.orders += 1;
    trendBuckets.set(month, bucket);
  }

  const observedMonths = [...trendBuckets.keys()].sort();
  const currentMonth = now.toISOString().slice(0, 7);
  const firstMonth = fromDate?.slice(0, 7) ?? observedMonths[0] ?? toDate?.slice(0, 7) ?? currentMonth;
  const lastMonth = toDate?.slice(0, 7) ?? [observedMonths.at(-1), currentMonth, fromDate?.slice(0, 7)].filter(Boolean).sort().at(-1)!;
  const firstOrdinal = monthOrdinal(firstMonth);
  const lastOrdinal = monthOrdinal(lastMonth);
  const monthlyTrend = firstOrdinal <= lastOrdinal
    ? Array.from({ length: lastOrdinal - firstOrdinal + 1 }, (_, index) => {
      const month = monthFromOrdinal(firstOrdinal + index);
      return trendBuckets.get(month) ?? {
        month, sales: 0, orders: 0, grossOrderValue: 0, grossSales: 0, cancelledOrders: 0, nonCancelledOrders: 0,
      };
    })
    : [];

  return {
    totalOrderCount: filtered.length,
    averageOrderValue: nonCancelledCount ? nonCancelledTotal / nonCancelledCount : 0,
    topSellingItems,
    mostOrderedItems,
    leastOrderedItems,
    orderedQuantities,
    priceComparisonByProduct: buildProductPriceComparison(filtered, products),
    salesTrendData: monthlyTrend,
    deliveryDateMonthlySeries: buildDeliveryDateMonthlySeries(filtered, fromDate, toDate),
    aiProductRankings: buildInsightProductRankings(orders, products, fromDate, toDate),
  };
}


export interface DashboardOrderSummary {
  activeOrderCount: number;
  orderStatusCounts: Array<{ status: Order['orderStatus']; count: number }>;
  topItems: Array<{
    productId: string;
    name: string;
    category: Product['category'] | null;
    unit: string | null;
    quantity: number;
  }>;
}

export function buildDashboardOrderSummary(orders: Order[], products: Product[]): DashboardOrderSummary {
  const statuses = new Map<Order['orderStatus'], number>();
  const productsById = new Map(products.map((product) => [product.id, product]));
  const items = new Map<string, DashboardOrderSummary['topItems'][number]>();
  let activeOrderCount = 0;

  for (const order of orders) {
    if (order.isSimulated === true) continue;
    statuses.set(order.orderStatus, (statuses.get(order.orderStatus) ?? 0) + 1);
    if (order.orderStatus !== 'delivered' && order.orderStatus !== 'cancelled') activeOrderCount += 1;
    if (order.orderStatus === 'cancelled') continue;
    for (const line of order.items) {
      const product = productsById.get(line.productId);
      const current = items.get(line.productId) ?? {
        productId: line.productId,
        name: line.name,
        category: product?.category ?? null,
        unit: product?.unit ?? null,
        quantity: 0,
      };
      current.quantity += line.quantity;
      items.set(line.productId, current);
    }
  }

  return {
    activeOrderCount,
    orderStatusCounts: [...statuses.entries()]
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([status, count]) => ({ status, count })),
    topItems: [...items.values()]
      .sort((left, right) => right.quantity - left.quantity || left.productId.localeCompare(right.productId))
      .slice(0, 4),
  };
}

export interface RecentActivityRecord {
  id: string;
  kind: 'order_recorded' | 'stock_movement';
  occurredAt: string;
  referenceNumber: string;
  orderStatus?: Order['orderStatus'];
  customerName?: string;
  orderTotal?: number;
  movementType?: StockMovement['type'];
  productId?: string;
  productName?: string;
  unit?: string;
  quantity?: number;
}

export interface AnnualPurchaseSummaryRow {
  materialType: Product['category'] | 'unknown';
  supplier: string;
  productId: string;
  productName: string;
  sku: string;
  unit: string;
  transactionCount: number;
  totalQuantity: number;
  totalCost: number;
  unpricedReceiptCount: number;
  unpricedQuantity: number;
}

export interface MonthlyQuantity {
  month: string;
  quantity: number;
}

export type MovementClassification = 'fast_moving' | 'slow_moving';
export type ItemStockAvailabilityStatus = 'out_of_stock' | 'low_stock' | 'adequate';

export interface MovementClassificationRow extends MonthlyQuantity {
  classification: MovementClassification;
}

export interface ItemMovementRow {
  productId: string;
  name: string;
  sku: string;
  category: Product['category'];
  unit: string;
  status: Product['status'];
  quantity: number;
  threshold: number;
  currentStock: number;
  reorderPoint: number;
  availabilityStatus: ItemStockAvailabilityStatus;
  classification: MovementClassification;
}

export interface ItemMovementCursor {
  name: string;
  productId: string;
}

function compareTextCodePoints(left: string, right: string): number {
  const leftPoints = Array.from(left, (character) => character.codePointAt(0)!);
  const rightPoints = Array.from(right, (character) => character.codePointAt(0)!);
  const sharedLength = Math.min(leftPoints.length, rightPoints.length);
  for (let index = 0; index < sharedLength; index += 1) {
    if (leftPoints[index] !== rightPoints[index]) return leftPoints[index] - rightPoints[index];
  }
  return leftPoints.length - rightPoints.length;
}

function parseDateOnly(value: string | undefined, endExclusive = false): number | undefined {
  if (!value) return undefined;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error('fromDate and toDate must be valid YYYY-MM-DD dates');
  const date = new Date(`${value}T00:00:00.000Z`);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw new Error('fromDate and toDate must be valid YYYY-MM-DD dates');
  }
  if (endExclusive) date.setUTCDate(date.getUTCDate() + 1);
  return date.getTime();
}

export function buildItemMovementClassification(
  movements: StockMovement[],
  products: Product[],
  fromDate?: string,
  toDate?: string,
  threshold = 10,
): ItemMovementRow[] {
  const startAt = parseDateOnly(fromDate);
  const endAt = parseDateOnly(toDate, true);
  if (fromDate && toDate && fromDate > toDate) throw new Error('fromDate must be on or before toDate');
  if (!Number.isFinite(threshold) || threshold < 0) throw new Error('threshold must be a non-negative number');

  const quantities = new Map<string, number>();
  for (const movement of movements) {
    if (movement.type !== 'outbound') continue;
    const occurredAt = Date.parse(movement.occurredAt);
    if (!Number.isFinite(occurredAt) || (startAt !== undefined && occurredAt < startAt) || (endAt !== undefined && occurredAt >= endAt)) continue;
    quantities.set(movement.productId, (quantities.get(movement.productId) ?? 0) + movement.quantity);
  }

  return products.map((product) => {
    const quantity = quantities.get(product.id) ?? 0;
    const classification: MovementClassification = quantity > 0 && quantity >= threshold ? 'fast_moving' : 'slow_moving';
    const availabilityStatus: ItemStockAvailabilityStatus = product.stock <= 0
      ? 'out_of_stock'
      : product.stock <= product.threshold ? 'low_stock' : 'adequate';
    return {
      productId: product.id,
      name: product.name,
      sku: product.sku,
      category: product.category,
      unit: product.unit,
      status: product.status,
      quantity,
      threshold,
      currentStock: product.stock,
      reorderPoint: product.threshold,
      availabilityStatus,
      classification,
    };
  }).sort((left, right) => compareTextCodePoints(left.name, right.name) || compareTextCodePoints(left.productId, right.productId));
}

export function paginateItemMovement(
  rows: ItemMovementRow[],
  limit: number,
  cursor: ItemMovementCursor | null,
) {
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new Error('limit must be an integer between 1 and 100');
  const afterCursor = cursor
    ? rows.filter((row) => compareTextCodePoints(row.name, cursor.name) > 0 || (row.name === cursor.name && compareTextCodePoints(row.productId, cursor.productId) > 0))
    : rows;
  const lookahead = afterCursor.slice(0, limit + 1);
  const pageRows = lookahead.slice(0, limit);
  const last = pageRows.at(-1);
  const outboundByUnit = new Map<string, number>();
  for (const row of rows) {
    if (row.quantity > 0) outboundByUnit.set(row.unit, (outboundByUnit.get(row.unit) ?? 0) + row.quantity);
  }
  const summary = {
    productCount: rows.length,
    fastMovingCount: rows.filter((row) => row.classification === 'fast_moving').length,
    slowMovingCount: rows.filter((row) => row.classification === 'slow_moving').length,
    outboundByUnit: [...outboundByUnit].map(([unit, quantity]) => ({ unit, quantity })).sort((left, right) => left.unit.localeCompare(right.unit)),
  };
  const hasMore = lookahead.length > limit;
  return {
    rows: pageRows,
    summary,
    page: { limit, totalCount: rows.length, hasMore, nextCursor: hasMore && last ? { name: last.name, productId: last.productId } : null },
  };
}

export interface SesForecastResult {
  alpha: number;
  forecast: number;
}

function monthKey(isoDate: string): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) throw new Error('invalid date');
  return date.toISOString().slice(0, 7);
}

function yearValue(isoDate: string): number {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) throw new Error('invalid date');
  return date.getUTCFullYear();
}

function roundTwo(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function buildDashboardMonthlySalesTrend(
  orders: Order[],
  range?: DashboardSalesRange,
  now = new Date(),
): DashboardMonthlySalesTrendRow[] {
  const byMonth = new Map<string, DashboardMonthlySalesTrendRow>();
  const rowFor = (month: string) => {
    const existing = byMonth.get(month);
    if (existing) return existing;
    const created = {
      month, transactionCount: 0, cancelledTransactionCount: 0, nonCancelledTransactionCount: 0,
      grossOrderValue: 0, grossSales: 0,
    };
    byMonth.set(month, created);
    return created;
  };

  for (const order of orders) {
    if (order.isSimulated === true) continue;
    const recordedMonth = monthKey(order.createdAt);
    const recorded = rowFor(recordedMonth);
    recorded.transactionCount += 1;
    if (order.orderStatus === 'cancelled') recorded.cancelledTransactionCount += 1;
    else {
      recorded.nonCancelledTransactionCount += 1;
      recorded.grossOrderValue = roundTwo(recorded.grossOrderValue + order.total);
    }
    if (order.orderStatus === 'delivered' && order.deliveryDate) {
      const deliveryMonth = order.deliveryDate.slice(0, 7);
      if (/^\d{4}-(0[1-9]|1[0-2])$/.test(deliveryMonth)) {
        const delivered = rowFor(deliveryMonth);
        delivered.grossSales = roundTwo(delivered.grossSales + order.total);
      }
    }
  }

  if (!range) return [...byMonth.values()].sort((a, b) => a.month.localeCompare(b.month));

  const currentMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const currentKey = currentMonth.toISOString().slice(0, 7);
  const observedMonths = [...byMonth.keys()].filter((month) => month <= currentKey);
  if (range === 'ALL' && observedMonths.length === 0) return [];

  const monthCount = range === '6M' ? 6 : range === '1Y' ? 12 : undefined;
  const firstMonth = monthCount
    ? new Date(Date.UTC(currentMonth.getUTCFullYear(), currentMonth.getUTCMonth() - monthCount + 1, 1))
    : new Date(`${observedMonths.sort()[0]}-01T00:00:00.000Z`);
  const rows: DashboardMonthlySalesTrendRow[] = [];
  const cursor = new Date(firstMonth);
  while (cursor <= currentMonth) {
    const month = cursor.toISOString().slice(0, 7);
    rows.push(byMonth.get(month) ?? {
      month, transactionCount: 0, cancelledTransactionCount: 0, nonCancelledTransactionCount: 0,
      grossOrderValue: 0, grossSales: 0,
    });
    cursor.setUTCMonth(cursor.getUTCMonth() + 1);
  }
  return rows;
}

export function buildMonthlySalesTrend(
  orders: Order[],
  range?: DashboardSalesRange,
  now = new Date(),
): MonthlySalesTrendRow[] {
  const byMonth = new Map<string, MonthlySalesTrendRow>();
  for (const order of orders) {
    if (order.isSimulated === true || order.orderStatus === 'cancelled') continue;
    const month = monthKey(order.createdAt);
    const current = byMonth.get(month) ?? { month, transactionCount: 0, grossSales: 0 };
    current.transactionCount += 1;
    current.grossSales = roundTwo(current.grossSales + order.total);
    byMonth.set(month, current);
  }

  if (!range) return [...byMonth.values()].sort((a, b) => a.month.localeCompare(b.month));

  const currentMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const observedMonths = [...byMonth.keys()].filter((month) => month <= currentMonth.toISOString().slice(0, 7));
  if (range === 'ALL' && observedMonths.length === 0) return [];

  const monthCount = range === '6M' ? 6 : range === '1Y' ? 12 : undefined;
  const firstMonth = monthCount
    ? new Date(Date.UTC(currentMonth.getUTCFullYear(), currentMonth.getUTCMonth() - monthCount + 1, 1))
    : new Date(`${observedMonths.sort()[0]}-01T00:00:00.000Z`);
  const rows: MonthlySalesTrendRow[] = [];
  const cursor = new Date(firstMonth);
  while (cursor <= currentMonth) {
    const month = cursor.toISOString().slice(0, 7);
    rows.push(byMonth.get(month) ?? { month, transactionCount: 0, grossSales: 0 });
    cursor.setUTCMonth(cursor.getUTCMonth() + 1);
  }
  return rows;
}

export function buildRecentActivity(
  orders: Order[],
  products: Product[],
  movements: StockMovement[],
  limit = 6,
): RecentActivityRecord[] {
  if (!Number.isInteger(limit) || limit < 1 || limit > 20) {
    throw new Error('limit must be an integer between 1 and 20');
  }

  const productById = new Map(products.map((product) => [product.id, product]));
  const activities: RecentActivityRecord[] = [];

  for (const order of orders) {
    if (!Number.isFinite(Date.parse(order.createdAt))) continue;
    activities.push({
      id: `order:${order.id}`,
      kind: 'order_recorded',
      occurredAt: order.createdAt,
      referenceNumber: order.referenceNumber,
      orderStatus: order.orderStatus,
      customerName: order.customerName,
      orderTotal: order.total,
    });
  }

  for (const movement of movements) {
    if (!Number.isFinite(Date.parse(movement.occurredAt))) continue;
    const product = productById.get(movement.productId);
    activities.push({
      id: `movement:${movement.id}`,
      kind: 'stock_movement',
      occurredAt: movement.occurredAt,
      referenceNumber: movement.referenceNo,
      movementType: movement.type,
      productId: movement.productId,
      productName: product?.name,
      unit: product?.unit,
      quantity: movement.quantity,
    });
  }

  return activities
    .sort((a, b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt) || a.id.localeCompare(b.id))
    .slice(0, limit);
}

function comparePurchaseKey(left: string, right: string): number {
  const leftPoints = Array.from(left, (character) => character.codePointAt(0)!);
  const rightPoints = Array.from(right, (character) => character.codePointAt(0)!);
  const sharedLength = Math.min(leftPoints.length, rightPoints.length);
  for (let index = 0; index < sharedLength; index += 1) {
    if (leftPoints[index] !== rightPoints[index]) return leftPoints[index] - rightPoints[index];
  }
  return leftPoints.length - rightPoints.length;
}

export function buildAnnualPurchaseSummary(
  movements: StockMovement[],
  products: Product[],
  year: number,
): AnnualPurchaseSummaryRow[] {
  const productById = new Map(products.map((product) => [product.id, product]));
  const byGroup = new Map<string, AnnualPurchaseSummaryRow>();

  for (const movement of movements) {
    if (movement.type !== 'inbound') continue;
    if (yearValue(movement.occurredAt) !== year) continue;

    const product = productById.get(movement.productId);
    const materialType = product?.category ?? 'unknown';
    const supplier = movement.supplier?.trim() || 'Unspecified';
    const productId = movement.productId;
    const key = materialType + '\u0000' + supplier + '\u0000' + productId;
    const current = byGroup.get(key) ?? {
      materialType,
      supplier,
      productId,
      productName: product?.name ?? 'Unknown product',
      sku: product?.sku ?? '—',
      unit: product?.unit ?? 'unknown',
      transactionCount: 0,
      totalQuantity: 0,
      totalCost: 0,
      unpricedReceiptCount: 0,
      unpricedQuantity: 0,
    };
    current.transactionCount += 1;
    current.totalQuantity += movement.quantity;
    if (movement.unitCost === undefined) {
      current.unpricedReceiptCount += 1;
      current.unpricedQuantity += movement.quantity;
    } else {
      current.totalCost = roundTwo(current.totalCost + movement.quantity * movement.unitCost);
    }
    byGroup.set(key, current);
  }

  return [...byGroup.values()].sort((a, b) => (
    comparePurchaseKey(a.materialType, b.materialType)
      || comparePurchaseKey(a.supplier, b.supplier)
      || comparePurchaseKey(a.productId, b.productId)
  ));
}

export interface AnnualPurchaseCursor {
  materialType: string;
  supplier: string;
  productId: string;
}

export function paginateAnnualPurchaseSummary(
  rows: AnnualPurchaseSummaryRow[],
  limit: number,
  cursor: AnnualPurchaseCursor | null,
) {
  const compare = comparePurchaseKey;
  const filtered = cursor
    ? rows.filter((row) => compare(row.materialType, cursor.materialType) > 0
      || (row.materialType === cursor.materialType && compare(row.supplier, cursor.supplier) > 0)
      || (row.materialType === cursor.materialType && row.supplier === cursor.supplier && compare(row.productId, cursor.productId) > 0))
    : rows;
  const selected = filtered.slice(0, limit + 1);
  const hasMore = selected.length > limit;
  const pageRows = selected.slice(0, limit);
  const last = pageRows.at(-1);
  return {
    rows: pageRows,
    page: {
      limit,
      totalCount: rows.length,
      hasMore,
      nextCursor: hasMore && last ? { materialType: last.materialType, supplier: last.supplier, productId: last.productId } : null,
    },
  };
}

export function buildMonthlyOutboundQuantities(movements: StockMovement[]): MonthlyQuantity[] {
  const byMonth = new Map<string, MonthlyQuantity>();
  for (const movement of movements) {
    if (movement.type !== 'outbound') continue;
    const month = monthKey(movement.occurredAt);
    const current = byMonth.get(month) ?? { month, quantity: 0 };
    current.quantity += movement.quantity;
    byMonth.set(month, current);
  }
  return [...byMonth.values()].sort((a, b) => a.month.localeCompare(b.month));
}

export interface MonthlyStockMovementRow {
  month: string;
  unit: string;
  inboundQuantity: number;
  outboundQuantity: number;
  inboundMovementCount: number;
  outboundMovementCount: number;
}

export interface MonthlyStockMovementReport {
  period: { startMonth: string; endMonth: string; months: number };
  months: string[];
  units: string[];
  rows: MonthlyStockMovementRow[];
}

export function buildMonthlyStockMovementReport(
  aggregates: MonthlyStockMovementRow[],
  startAt: Date,
  endAt: Date,
): MonthlyStockMovementReport {
  const isMonthBoundary = (date: Date) => date.getUTCDate() === 1 && date.getUTCHours() === 0
    && date.getUTCMinutes() === 0 && date.getUTCSeconds() === 0 && date.getUTCMilliseconds() === 0;
  if (!Number.isFinite(startAt.getTime()) || !Number.isFinite(endAt.getTime()) || startAt >= endAt || !isMonthBoundary(startAt)) {
    throw new Error('monthly stock movement requires an increasing UTC month window starting at a month boundary');
  }

  const months: string[] = [];
  const finalIncludedAt = new Date(endAt.getTime() - 1);
  const lastIncludedMonth = new Date(Date.UTC(finalIncludedAt.getUTCFullYear(), finalIncludedAt.getUTCMonth(), 1));
  for (let cursor = new Date(startAt); cursor <= lastIncludedMonth; cursor = new Date(Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth() + 1, 1))) {
    months.push(cursor.toISOString().slice(0, 7));
    if (months.length > 60) throw new Error('monthly stock movement is limited to 60 months');
  }
  if (!months.length) throw new Error('monthly stock movement window must include at least one month');
  const monthSet = new Set(months);
  const byKey = new Map<string, MonthlyStockMovementRow>();
  for (const aggregate of aggregates) {
    if (!monthSet.has(aggregate.month)) continue;
    const unit = aggregate.unit.trim() || 'unknown';
    const key = JSON.stringify([aggregate.month, unit]);
    const current = byKey.get(key) ?? {
      month: aggregate.month, unit, inboundQuantity: 0, outboundQuantity: 0,
      inboundMovementCount: 0, outboundMovementCount: 0,
    };
    current.inboundQuantity += aggregate.inboundQuantity;
    current.outboundQuantity += aggregate.outboundQuantity;
    current.inboundMovementCount += aggregate.inboundMovementCount;
    current.outboundMovementCount += aggregate.outboundMovementCount;
    byKey.set(key, current);
  }
  const units = [...new Set([...byKey.values()].map((row) => row.unit))].sort((left, right) => left.localeCompare(right));
  const rows = months.flatMap((month) => units.map((unit) => byKey.get(JSON.stringify([month, unit])) ?? ({
    month, unit, inboundQuantity: 0, outboundQuantity: 0, inboundMovementCount: 0, outboundMovementCount: 0,
  })));
  return {
    period: { startMonth: months[0]!, endMonth: months.at(-1)!, months: months.length },
    months,
    units,
    rows,
  };
}

export function buildMonthlyStockMovementByUnit(
  movements: StockMovement[],
  products: Product[],
  startAt: Date,
  endAt: Date,
  asOfAt?: Date,
): MonthlyStockMovementReport {
  const productById = new Map(products.map((product) => [product.id, product]));
  const aggregates = new Map<string, MonthlyStockMovementRow>();
  for (const movement of movements) {
    if (movement.type !== 'inbound' && movement.type !== 'outbound') continue;
    const occurredAt = Date.parse(movement.occurredAt);
    if (!Number.isFinite(occurredAt) || occurredAt < startAt.getTime() || occurredAt >= endAt.getTime()
      || (asOfAt && occurredAt > asOfAt.getTime())) continue;
    const month = new Date(occurredAt).toISOString().slice(0, 7);
    const unit = productById.get(movement.productId)?.unit?.trim() || 'unknown';
    const key = JSON.stringify([month, unit]);
    const row = aggregates.get(key) ?? {
      month, unit, inboundQuantity: 0, outboundQuantity: 0,
      inboundMovementCount: 0, outboundMovementCount: 0,
    };
    if (movement.type === 'inbound') {
      row.inboundQuantity += movement.quantity;
      row.inboundMovementCount += 1;
    } else {
      row.outboundQuantity += movement.quantity;
      row.outboundMovementCount += 1;
    }
    aggregates.set(key, row);
  }
  return buildMonthlyStockMovementReport([...aggregates.values()], startAt, endAt);
}

export interface OutboundMovementByUnit {
  unit: string;
  quantity: number;
  movementCount: number;
}

export function buildOutboundMovementByUnit(
  movements: StockMovement[],
  products: Product[],
  startAt: Date,
  endAt: Date,
): OutboundMovementByUnit[] {
  if (!Number.isFinite(startAt.getTime()) || !Number.isFinite(endAt.getTime()) || startAt >= endAt) {
    throw new Error('movement summary requires a valid increasing date range');
  }
  const productById = new Map(products.map((product) => [product.id, product]));
  const byUnit = new Map<string, OutboundMovementByUnit>();
  for (const movement of movements) {
    if (movement.type !== 'outbound') continue;
    const occurredAt = Date.parse(movement.occurredAt);
    if (!Number.isFinite(occurredAt) || occurredAt < startAt.getTime() || occurredAt >= endAt.getTime()) continue;
    const rawUnit = productById.get(movement.productId)?.unit?.trim();
    const unit = rawUnit || 'unknown';
    const current = byUnit.get(unit) ?? { unit, quantity: 0, movementCount: 0 };
    current.quantity += movement.quantity;
    current.movementCount += 1;
    byUnit.set(unit, current);
  }
  return [...byUnit.values()].sort((left, right) => left.unit.localeCompare(right.unit));
}

export function classifyMovement(monthlyMovements: MonthlyQuantity[], threshold = 10): MovementClassificationRow[] {
  if (!Number.isFinite(threshold) || threshold < 0) throw new Error('threshold must be a non-negative number');
  return [...monthlyMovements]
    .sort((a, b) => a.month.localeCompare(b.month))
    .map((movement) => ({
      ...movement,
      classification: movement.quantity >= threshold ? 'fast_moving' : 'slow_moving',
    }));
}

export function simpleExponentialSmoothingForecast(quantities: number[], alpha = 0.3): SesForecastResult {
  if (!Number.isFinite(alpha) || alpha <= 0 || alpha > 1) {
    throw new Error('alpha must be greater than 0 and less than or equal to 1');
  }
  if (!Array.isArray(quantities) || quantities.length === 0) throw new Error('quantities must not be empty');
  if (quantities.some((quantity) => !Number.isFinite(quantity))) throw new Error('quantities must be finite numbers');

  // Deterministic SES initialization: the first one-step forecast is F1 = A1.
  let forecast = quantities[0];
  for (let index = 1; index < quantities.length; index += 1) {
    forecast = alpha * quantities[index] + (1 - alpha) * forecast;
  }
  return { alpha, forecast: roundTwo(forecast) };
}

export function isDiscreteForecastUnit(unit: string, unitKind?: ForecastUnitKind): boolean {
  return resolveForecastUnitKind(unit, unitKind) === 'discrete';
}

export function roundForecastQuantityForDisplay(value: number, unit: string, unitKind?: ForecastUnitKind): number | null {
  if (!Number.isFinite(value) || !resolveForecastUnitKind(unit, unitKind)) return null;
  return isDiscreteForecastUnit(unit, unitKind) ? Math.ceil(value) : value;
}

export type PolicyAssessment = 'below_reorder_point' | 'below_forecast' | 'adequate' | 'insufficient_history' | 'unit_classification_required';
export interface DemandForecastProduct {
  productId: string; sku: string; name: string; category: Product['category']; unit: string;
  price: number;
  currentStock: number; reorderPoint: number; history: MonthlyQuantity[]; positiveMonths: number;
  currentMonthToDateQuantity: number;
  unitKind?: ForecastUnitKind;
  forecastQuantity: number | null; status: 'available' | 'insufficient_history' | 'unit_classification_required';
  stockCoverageDays: number | null; recommendedOrderQuantity: number | null;
  policyAssessment: PolicyAssessment;
}
export interface DemandForecastReport {
  method: 'simple_exponential_smoothing'; alpha: number; horizonMonths: 1; minimumPositiveMonths: 3;
  generatedAt: string; historyMonths: number; assumption: string;
  products: DemandForecastProduct[];
  summary: { productCount: number; availableForecasts: number; insufficientHistory: number; unitClassificationRequired: number;
    belowReorderPoint: number; recommendedOrderQuantity: number };
}

function completeMonthKeys(now: Date, count: number): string[] {
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  return Array.from({ length: count }, (_, index) => {
    const month = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() - count + index, 1));
    return month.toISOString().slice(0, 7);
  });
}

export const DEMAND_FORECAST_ASSUMPTION = 'SES initializes F1 = A1 (the first observed quantity) and retains forecasts to two decimal places. Standard Inventory units have explicit discrete/continuous mappings; nonstandard units require an explicit mapping before a forecast is available. Display forecasts for discrete units round up to whole units, continuous units retain two-decimal precision, and backtest errors use the unrounded two-decimal SES forecast. Current-policy assessment only; suggested order quantity targets one forecast month plus the current reorder point. No historical stockout, lead-time, or holding-cost effects are inferred.';

export function buildDemandForecast(orders: Order[], products: Product[], historyMonths = 12, now = new Date()): DemandForecastReport {
  if (!Number.isInteger(historyMonths) || historyMonths < 1 || historyMonths > 60) throw new Error('historyMonths must be an integer between 1 and 60');
  const months = completeMonthKeys(now, historyMonths);
  const currentMonth = monthKey(now.toISOString());
  const quantities = new Map<string, Map<string, number>>();
  const currentMonthQuantities = new Map<string, number>();
  for (const product of products) quantities.set(product.id, new Map(months.map((month) => [month, 0])));
  for (const product of products) currentMonthQuantities.set(product.id, 0);
  for (const order of orders) {
    if (order.isSimulated === true || order.orderStatus !== 'delivered') continue;
    const month = monthKey(order.createdAt);
    if (month === currentMonth && new Date(order.createdAt).getTime() < now.getTime()) {
      for (const item of order.items) {
        if (currentMonthQuantities.has(item.productId)) {
          currentMonthQuantities.set(item.productId, (currentMonthQuantities.get(item.productId) ?? 0) + item.quantity);
        }
      }
    }
    if (!months.includes(month)) continue;
    for (const item of order.items) {
      const byMonth = quantities.get(item.productId);
      if (byMonth?.has(month)) byMonth.set(month, (byMonth.get(month) ?? 0) + item.quantity);
    }
  }
  const reportProducts = products.map((product): DemandForecastProduct => {
    const history = months.map((month) => ({ month, quantity: quantities.get(product.id)?.get(month) ?? 0 }));
    const positiveMonths = history.filter((row) => row.quantity > 0).length;
    const enoughHistory = positiveMonths >= 3;
    const unitKind = resolveForecastUnitKind(product.unit, product.unitKind) ?? undefined;
    const modelForecast = enoughHistory && unitKind ? simpleExponentialSmoothingForecast(history.map((row) => row.quantity)).forecast : null;
    const forecastQuantity = modelForecast;
    const coverage = modelForecast !== null && modelForecast > 0 ? Math.round(product.stock / modelForecast * 30) : null;
    const recommended = modelForecast === null ? null : unitKind === 'discrete'
      ? Math.max(0, Math.ceil(modelForecast + product.threshold - product.stock))
      : roundTwo(Math.max(0, modelForecast + product.threshold - product.stock));
    const status: DemandForecastProduct['status'] = !enoughHistory ? 'insufficient_history'
      : !unitKind ? 'unit_classification_required' : 'available';
    const policyAssessment: PolicyAssessment = product.stock <= product.threshold ? 'below_reorder_point'
      : !enoughHistory ? 'insufficient_history'
      : !unitKind ? 'unit_classification_required'
      : product.stock < (forecastQuantity ?? 0) ? 'below_forecast' : 'adequate';
    return { productId: product.id, sku: product.sku, name: product.name, category: product.category, unit: product.unit, unitKind, price: product.price,
      currentStock: product.stock, reorderPoint: product.threshold, history, positiveMonths,
      currentMonthToDateQuantity: currentMonthQuantities.get(product.id) ?? 0, forecastQuantity,
      status, stockCoverageDays: coverage,
      recommendedOrderQuantity: recommended, policyAssessment };
  });
  return {
    method: 'simple_exponential_smoothing', alpha: 0.3, horizonMonths: 1, minimumPositiveMonths: 3,
    generatedAt: now.toISOString(), historyMonths, assumption: DEMAND_FORECAST_ASSUMPTION,
    products: reportProducts,
    summary: { productCount: products.length, availableForecasts: reportProducts.filter((p) => p.status === 'available').length,
      insufficientHistory: reportProducts.filter((p) => p.status === 'insufficient_history').length,
      unitClassificationRequired: reportProducts.filter((p) => !p.unitKind).length,
      belowReorderPoint: reportProducts.filter((p) => p.policyAssessment === 'below_reorder_point').length,
      recommendedOrderQuantity: reportProducts.reduce((sum, p) => sum + (p.recommendedOrderQuantity ?? 0), 0) },
  };
}

export interface DemandForecastBacktestPeriod {
  month: string;
  positiveHistoryMonths: number;
  forecastQuantity: number | null;
  actualQuantity: number;
  absoluteError: number | null;
  previousMonthForecastQuantity: number;
  previousMonthAbsoluteError: number | null;
}

export interface DemandForecastBacktest {
  productId: string;
  method: 'simple_exponential_smoothing';
  alpha: 0.3;
  historyMonths: number;
  minimumPositiveMonths: 3;
  salesDateBasis: 'delivered_order_created_month_utc';
  generatedAt: string;
  periods: DemandForecastBacktestPeriod[];
  summary: {
    evaluatedMonths: number;
    totalActualQuantity: number;
    meanAbsoluteError: number | null;
    weightedAbsolutePercentageError: number | null;
    previousMonthBaseline: { meanAbsoluteError: number | null; weightedAbsolutePercentageError: number | null };
  };
}

export function buildDemandForecastBacktestFromMonthlyHistory(
  productId: string,
  monthlyHistory: MonthlyQuantity[],
  backtestMonths = 6,
  historyMonths = 12,
  now = new Date(),
): DemandForecastBacktest {
  if (!Number.isInteger(backtestMonths) || backtestMonths < 1 || backtestMonths > 12) throw new Error('backtestMonths must be an integer between 1 and 12');
  if (!Number.isInteger(historyMonths) || historyMonths < 1 || historyMonths > 60) throw new Error('historyMonths must be an integer between 1 and 60');
  const quantities = new Map(monthlyHistory.map(({ month, quantity }) => [month, quantity]));
  const targetMonths = completeMonthKeys(now, backtestMonths);
  const periods = targetMonths.map((month): DemandForecastBacktestPeriod => {
    const [year, monthNumber] = month.split('-').map(Number);
    // The target month and every later month are excluded from this fit window.
    const firstHistoryMonth = new Date(Date.UTC(year, monthNumber - 1 - historyMonths, 1));
    const history = Array.from({ length: historyMonths }, (_, index) => {
      const historyMonth = new Date(Date.UTC(firstHistoryMonth.getUTCFullYear(), firstHistoryMonth.getUTCMonth() + index, 1)).toISOString().slice(0, 7);
      return { month: historyMonth, quantity: quantities.get(historyMonth) ?? 0 };
    });
    const positiveHistoryMonths = history.filter((entry) => entry.quantity > 0).length;
    const forecastQuantity = positiveHistoryMonths >= 3
      ? simpleExponentialSmoothingForecast(history.map((entry) => entry.quantity)).forecast
      : null;
    const previousMonthForecastQuantity = history.at(-1)?.quantity ?? 0;
    const actualQuantity = quantities.get(month) ?? 0;
    return {
      month,
      positiveHistoryMonths,
      forecastQuantity,
      actualQuantity,
      absoluteError: forecastQuantity === null ? null : roundTwo(Math.abs(forecastQuantity - actualQuantity)),
      previousMonthForecastQuantity,
      previousMonthAbsoluteError: forecastQuantity === null ? null : roundTwo(Math.abs(previousMonthForecastQuantity - actualQuantity)),
    };
  });
  // Compare SES and the previous-month-naive baseline over identical eligible targets.
  const evaluatedPeriods = periods.filter((period) => period.forecastQuantity !== null && period.absoluteError !== null);
  const errors = evaluatedPeriods.map((period) => period.absoluteError!);
  const baselineErrors = evaluatedPeriods.map((period) => period.previousMonthAbsoluteError!);
  const totalActualQuantity = evaluatedPeriods.reduce((sum, period) => sum + period.actualQuantity, 0);
  // WAPE = total absolute error / total actual quantity; zero denominators stay unavailable.
  const weightedAbsolutePercentageError = totalActualQuantity > 0
    ? roundTwo(errors.reduce((sum, error) => sum + error, 0) / totalActualQuantity * 100)
    : null;
  const baselineWeightedAbsolutePercentageError = totalActualQuantity > 0
    ? roundTwo(baselineErrors.reduce((sum, error) => sum + error, 0) / totalActualQuantity * 100)
    : null;
  return {
    productId,
    method: 'simple_exponential_smoothing',
    alpha: 0.3,
    historyMonths,
    minimumPositiveMonths: 3,
    salesDateBasis: 'delivered_order_created_month_utc',
    generatedAt: now.toISOString(),
    periods,
    summary: {
      evaluatedMonths: errors.length,
      totalActualQuantity: roundTwo(totalActualQuantity),
      meanAbsoluteError: errors.length ? roundTwo(errors.reduce((sum, value) => sum + value, 0) / errors.length) : null,
      weightedAbsolutePercentageError,
      previousMonthBaseline: {
        meanAbsoluteError: baselineErrors.length ? roundTwo(baselineErrors.reduce((sum, value) => sum + value, 0) / baselineErrors.length) : null,
        weightedAbsolutePercentageError: baselineWeightedAbsolutePercentageError,
      },
    },
  };
}

export function buildDemandForecastBacktest(
  orders: Order[],
  productId: string,
  backtestMonths = 6,
  historyMonths = 12,
  now = new Date(),
): DemandForecastBacktest {
  if (!Number.isInteger(backtestMonths) || backtestMonths < 1 || backtestMonths > 12) throw new Error('backtestMonths must be an integer between 1 and 12');
  if (!Number.isInteger(historyMonths) || historyMonths < 1 || historyMonths > 60) throw new Error('historyMonths must be an integer between 1 and 60');
  const firstMonth = completeMonthKeys(now, backtestMonths + historyMonths)[0];
  const quantities = new Map<string, number>();
  for (const order of orders) {
    if (order.isSimulated === true || order.orderStatus !== 'delivered') continue;
    const month = monthKey(order.createdAt);
    if (month < firstMonth || month >= now.toISOString().slice(0, 7)) continue;
    for (const item of order.items) {
      if (item.productId === productId) quantities.set(month, (quantities.get(month) ?? 0) + item.quantity);
    }
  }
  const monthlyHistory = Array.from({ length: backtestMonths + historyMonths }, (_, index) => {
    const [year, month] = firstMonth.split('-').map(Number);
    const monthKeyValue = new Date(Date.UTC(year, month - 1 + index, 1)).toISOString().slice(0, 7);
    return { month: monthKeyValue, quantity: quantities.get(monthKeyValue) ?? 0 };
  });
  return buildDemandForecastBacktestFromMonthlyHistory(productId, monthlyHistory, backtestMonths, historyMonths, now);
}

export interface DemandForecastCursor { name: string; productId: string }

export function paginateDemandForecast(report: DemandForecastReport, limit: number, cursor: DemandForecastCursor | null = null) {
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new Error('limit must be an integer between 1 and 100');
  const compare = (left: DemandForecastProduct, right: DemandForecastProduct) => {
    if (left.name !== right.name) return left.name < right.name ? -1 : 1;
    if (left.productId === right.productId) return 0;
    return left.productId < right.productId ? -1 : 1;
  };
  const available = report.products.filter((product) => product.forecastQuantity !== null).sort(compare);
  const afterCursor = cursor
    ? available.filter((product) => product.name > cursor.name
      || (product.name === cursor.name && product.productId > cursor.productId))
    : available;
  const lookahead = afterCursor.slice(0, limit + 1);
  const products = lookahead.slice(0, limit);
  const hasMore = lookahead.length > limit;
  const last = products[products.length - 1];
  return {
    ...report,
    products,
    page: {
      limit,
      totalCount: available.length,
      hasMore,
      nextCursor: hasMore && last ? { name: last.name, productId: last.productId } : null,
    },
  };
}
