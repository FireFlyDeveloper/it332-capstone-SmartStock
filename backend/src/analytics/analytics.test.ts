/**
 * Analytics tests — deterministic reporting metrics for SmartStock.
 *
 * Author: FireFlyDeveloper
 * Last touched: 2026-07-17
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { Hono } from 'hono';
import { authRoutes } from '../auth/routes.js';
import { createUser, _resetUserStore, type Role } from '../auth/users.js';
import { hashPassword } from '../auth/hash.js';
import { _resetOrderStore, createOrder, listOrders } from '../orders/store.js';
import { _resetInventoryStore, createProduct, listProducts, recordInboundStock, recordOutboundStock } from '../inventory/store.js';
import { analyticsRoutes } from './routes.js';
import {
  buildAnnualPurchaseSummary,
  paginateAnnualPurchaseSummary,
  buildAnalyticsOrderSummary,
  buildInsightProductRankings,
  buildDeliveryDateMonthlySeries,
  buildYtdInboundPurchaseSummary,
  buildDashboardOrderSummary,
  buildMonthlySalesTrend,
  buildDashboardMonthlySalesTrend,
  buildMonthlyStockMovementByUnit,
  buildDemandForecast,
  buildDemandForecastBacktest,
  buildDemandForecastBacktestFromMonthlyHistory,
  paginateDemandForecast,
  classifyMovement,
  buildItemMovementClassification,
  paginateItemMovement,
  simpleExponentialSmoothingForecast,
  roundForecastQuantityForDisplay,
} from './analytics.js';

function buildApp() {
  const app = new Hono();
  app.route('/auth', authRoutes);
  app.route('/analytics', analyticsRoutes);
  return app;
}

async function seedUser(email: string, role: Role) {
  const passwordHash = await hashPassword('pass1234');
  return createUser({ email, name: email.split('@')[0], passwordHash, role });
}

async function login(app: Hono, email: string) {
  const res = await app.request('/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password: 'pass1234' }),
  });
  const json = (await res.json()) as { token: string };
  return json.token;
}

const AT = String.fromCharCode(64);
const ADMIN = 'analytics-admin' + AT + 'smartstock.local';
const STAFF = 'analytics-staff' + AT + 'smartstock.local';

function seedDeterministicOrders() {
  const jan = createOrder({
    referenceNumber: 'SS-2026-01001',
    customerName: 'Jan Customer',
    customerPhone: '+639****1001',
    deliveryAddress: 'Batangas',
    deliveryDate: '2026-01-20',
    paidAmount: 100,
    items: [{ productId: 'GLS-1', name: 'Glass', quantity: 2, unitPrice: 100 }],
  });
  jan.createdAt = '2026-01-15T10:00:00.000Z';

  const feb = createOrder({
    referenceNumber: 'SS-2026-02001',
    customerName: 'Feb Customer',
    customerPhone: '+639****2001',
    deliveryAddress: 'Manila',
    deliveryDate: '2026-02-20',
    paidAmount: 300,
    items: [{ productId: 'ALU-1', name: 'Aluminum', quantity: 3, unitPrice: 100 }],
  });
  feb.createdAt = '2026-02-05T10:00:00.000Z';

  const febCancelled = createOrder({
    referenceNumber: 'SS-2026-02002',
    customerName: 'Cancelled Customer',
    customerPhone: '+639****2002',
    deliveryAddress: 'Cavite',
    deliveryDate: '2026-02-21',
    paidAmount: 999,
    items: [{ productId: 'ALU-2', name: 'Aluminum Cancelled', quantity: 1, unitPrice: 999 }],
  });
  febCancelled.createdAt = '2026-02-10T10:00:00.000Z';
  febCancelled.orderStatus = 'cancelled';
}

async function seedDeterministicInventory() {
  const glass = await createProduct({ sku: 'GLS-AN-01', name: 'Analytics Glass', category: 'glass', unit: 'sheet', stock: 0, price: 100, threshold: 5 });
  const aluminum = await createProduct({ sku: 'ALU-AN-01', name: 'Analytics Aluminum', category: 'aluminum', unit: 'length', stock: 0, price: 50, threshold: 5 });

  await recordInboundStock(glass.id, { quantity: 10, unitCost: 100, referenceNo: 'PO-AN-001', supplier: 'Supplier A', occurredAt: '2026-01-10T00:00:00.000Z' });
  await recordInboundStock(glass.id, { quantity: 4, unitCost: 100, referenceNo: 'PO-AN-002', supplier: 'Supplier B', occurredAt: '2026-03-10T00:00:00.000Z' });
  await recordInboundStock(aluminum.id, { quantity: 6, unitCost: 50, referenceNo: 'PO-AN-003', supplier: 'Supplier A', occurredAt: '2026-01-12T00:00:00.000Z' });
  await recordOutboundStock(glass.id, { quantity: 7, referenceNo: 'SO-AN-001', occurredAt: '2026-02-01T00:00:00.000Z' });
  await recordOutboundStock(aluminum.id, { quantity: 2, referenceNo: 'SO-AN-002', occurredAt: '2026-02-03T00:00:00.000Z' });
}

describe('analytics pure functions', () => {
  it('compares delivered order-line selling prices with current listed prices for the same quantities', async () => {
    _resetOrderStore(false);
    _resetInventoryStore(false);
    const product = await createProduct({ sku: 'AN-CMP-01', name: 'Price Sample', category: 'glass', unit: 'sheet', stock: 10, price: 120, threshold: 3 });
    const createSale = (referenceNumber: string, deliveryDate: string, quantity: number, unitPrice: number) => createOrder({
      referenceNumber,
      customerName: 'Analytics Customer',
      customerPhone: '+639000000000',
      deliveryAddress: 'Batangas',
      deliveryDate,
      paidAmount: quantity * unitPrice,
      items: [{ productId: product.id, name: product.name, quantity, unitPrice }],
    });

    createSale('SS-CMP-001', '2026-01-12', 2, 80).orderStatus = 'delivered';
    createSale('SS-CMP-002', '2026-01-15', 1, 110).orderStatus = 'delivered';
    createSale('SS-CMP-003', '2026-01-18', 5, 40);
    createSale('SS-CMP-004', '2026-01-19', 7, 25).orderStatus = 'cancelled';
    createSale('SS-CMP-005', '2026-02-01', 9, 90).orderStatus = 'delivered';

    const summary = buildAnalyticsOrderSummary(listOrders(), listProducts(), '2026-01-01', '2026-01-31', new Date('2026-02-15T12:00:00.000Z'));
    expect(summary.priceComparisonByProduct).toEqual([{
      productId: product.id,
      name: 'Price Sample',
      category: 'glass',
      unit: 'sheet',
      quantitySold: 3,
      averageSellingUnitPrice: 90,
      actualSellingRevenue: 270,
      currentListedUnitPrice: 120,
      currentListedValue: 360,
      listedPriceDifference: 90,
    }]);
  });

  it('groups gross order value by order month while separating delivered sales and all transactions', () => {
    _resetOrderStore(false);
    seedDeterministicOrders();

    expect(buildDashboardMonthlySalesTrend(listOrders())).toEqual([
      { month: '2026-01', transactionCount: 1, cancelledTransactionCount: 0, nonCancelledTransactionCount: 1, grossOrderValue: 200, grossSales: 0 },
      { month: '2026-02', transactionCount: 2, cancelledTransactionCount: 1, nonCancelledTransactionCount: 1, grossOrderValue: 300, grossSales: 0 },
    ]);
  });

  it('builds compact Dashboard order metrics from backend orders', () => {
    _resetOrderStore(false);
    seedDeterministicOrders();

    expect(buildDashboardOrderSummary(listOrders(), [])).toEqual({
      activeOrderCount: 2,
      orderStatusCounts: [
        { status: 'cancelled', count: 1 },
        { status: 'processing', count: 2 },
      ],
      topItems: [
        { productId: 'ALU-1', name: 'Aluminum', category: null, unit: null, quantity: 3 },
        { productId: 'GLS-1', name: 'Glass', category: null, unit: null, quantity: 2 },
      ],
    });
  });

  it('builds a capped delivery-date monthly series with omitted-window metadata and cancelled-inclusive counts', () => {
    const products = [
      { id: 'a', name: 'A', category: 'glass' as const, unit: 'sheet', stock: 4, price: 20, threshold: 5, status: 'active' as const, sku: 'A-1' },
      { id: 'b', name: 'B', category: 'aluminum' as const, unit: 'length', stock: 8, price: 30, threshold: 5, status: 'active' as const, sku: 'B-1' },
    ];
    const result = buildDeliveryDateMonthlySeries([
      ...Array.from({ length: 14 }, (_, index) => ({ deliveryDate: new Date(Date.UTC(2025, index, 15)).toISOString().slice(0, 10), orderStatus: index === 13 ? 'cancelled' as const : 'delivered' as const, total: 100, items: [] })),
    ] as unknown as Parameters<typeof buildDeliveryDateMonthlySeries>[0], '2025-01-01', '2026-12-31');
    expect(result.months).toHaveLength(12);
    expect(result).toMatchObject({ omittedMonthCount: 12, omittedBefore: '2025-01', omittedAfter: null });
    expect(result.months.at(-1)).toMatchObject({ month: '2026-12', orderCount: 0, grossSales: 0 });
  });

  it('zero-fills selected delivery months with no orders', () => {
    const result = buildDeliveryDateMonthlySeries([
      { deliveryDate: '2026-02-10', orderStatus: 'delivered', total: 42, items: [] },
    ] as unknown as Parameters<typeof buildDeliveryDateMonthlySeries>[0], '2026-01-10', '2026-03-31', new Date('2026-03-31T12:00:00.000Z'));
    expect(result.months).toEqual([
      { month: '2026-01', orderCount: 0, grossSales: 0 },
      { month: '2026-02', orderCount: 1, grossSales: 42 },
      { month: '2026-03', orderCount: 0, grossSales: 0 },
    ]);
    expect(result.omittedMonthCount).toBe(0);
  });

  it('groups AI product rankings by unit, bounds groups/items, reports omitted units, and never ranks units by incomparable quantities', () => {
    const products = Array.from({ length: 36 }, (_, index) => ({
      id: `product-${index}`, name: `Item ${index}`, sku: `SKU-${index}`, category: 'glass' as const,
      unit: `unit-${Math.floor(index / 6)}`, stock: 10, price: 10, threshold: 5, status: 'active' as const,
    }));
    const orders = products.map((product, index) => ({
      deliveryDate: '2026-03-01', orderStatus: 'delivered' as const,
      items: [{ productId: product.id, name: product.name, quantity: (index + 1) * (index < 6 ? 100 : 1) }],
    }));
    const result = buildInsightProductRankings(orders as unknown as Parameters<typeof buildInsightProductRankings>[0], products);
    const ranked = result.allTime;
    expect(ranked.map((group) => group.unit)).toEqual(['unit-0', 'unit-1', 'unit-2', 'unit-3', 'unit-4']);
    expect(result.omittedUnitGroups).toEqual({ allTime: 1, allTimeFewest: 1, selectedRange: 1 });
    expect(ranked).toHaveLength(5);
    expect(ranked.every((group) => group.items.length <= 5)).toBe(true);
    expect(JSON.stringify(ranked)).not.toMatch(/product-|SKU-/);
    expect(ranked.find((group) => group.unit === 'unit-4')?.items[0]).toMatchObject({ name: 'Item 29', quantity: 30 });
  });

  it('aggregates current UTC YTD inbound purchases by category and category-unit with cost coverage', () => {
    const products = [
      { id: 'g', name: 'Glass', category: 'glass' as const, unit: 'sheet', stock: 0, price: 10, threshold: 5, status: 'active' as const, sku: 'G' },
      { id: 'a', name: 'Aluminum', category: 'aluminum' as const, unit: 'length', stock: 0, price: 20, threshold: 5, status: 'active' as const, sku: 'A' },
    ];
    const movements = [
      { id: 'm1', productId: 'g', type: 'inbound' as const, quantity: 2, unitCost: 10, occurredAt: '2026-01-01T00:00:00Z' },
      { id: 'm2', productId: 'g', type: 'inbound' as const, quantity: 3, occurredAt: '2026-05-01T00:00:00Z' },
      { id: 'm-now-plus-one-ms', productId: 'g', type: 'inbound' as const, quantity: 99, unitCost: 10, occurredAt: '2026-06-01T00:00:00.001Z' },
      { id: 'm3', productId: 'a', type: 'inbound' as const, quantity: 1, unitCost: 50, occurredAt: '2025-12-31T23:59:59Z' },
    ];
    expect(buildYtdInboundPurchaseSummary(movements as unknown as Parameters<typeof buildYtdInboundPurchaseSummary>[0], products, new Date('2026-06-01T00:00:00Z'))).toEqual({
      year: 2026,
      categories: [{ category: 'glass', transactionCount: 2, totalQuantity: 5, totalCost: 20, pricedReceipts: 1, unpricedReceipts: 1, pricedQuantity: 2, unpricedQuantity: 3 }],
      categoryUnits: [{ category: 'glass', unit: 'sheet', transactionCount: 2, totalQuantity: 5, totalCost: 20, pricedReceipts: 1, unpricedReceipts: 1, pricedQuantity: 2, unpricedQuantity: 3 }],
    });
  });

  it('builds compact Analytics order metrics and honors delivery-date filters', () => {
    _resetOrderStore(false);
    seedDeterministicOrders();
    const fixedNow = new Date('2026-03-15T12:00:00.000Z');
    listOrders()[0].orderStatus = 'delivered';

    const all = buildAnalyticsOrderSummary(listOrders(), [], undefined, undefined, fixedNow);
    expect(all).toMatchObject({
      totalOrderCount: 3,
      averageOrderValue: 250,
      topSellingItems: [
        { productId: 'ALU-1', name: 'Aluminum', quantity: 3, category: 'Unclassified' },
        { productId: 'GLS-1', name: 'Glass', quantity: 2, category: 'Unclassified' },
      ],
      orderedQuantities: { 'ALU-1': 3, 'GLS-1': 2 },
      salesTrendData: [
        { month: '2026-01', sales: 200, orders: 1, grossOrderValue: 200, grossSales: 200, cancelledOrders: 0, nonCancelledOrders: 1 },
        { month: '2026-02', sales: 300, orders: 2, grossOrderValue: 300, grossSales: 0, cancelledOrders: 1, nonCancelledOrders: 1 },
        { month: '2026-03', sales: 0, orders: 0, grossOrderValue: 0, grossSales: 0, cancelledOrders: 0, nonCancelledOrders: 0 },
      ],
      mostOrderedItems: [],
      leastOrderedItems: [],
    });

    expect(buildAnalyticsOrderSummary(listOrders(), [], '2026-01-20', '2026-01-20', fixedNow)).toMatchObject({
      totalOrderCount: 1,
      averageOrderValue: 200,
      salesTrendData: [{ month: '2026-01', sales: 200, orders: 1, grossOrderValue: 200, grossSales: 200, cancelledOrders: 0, nonCancelledOrders: 1 }],
    });
  });

  it('uses the delivery month for delivered sales and splits cancelled transactions', () => {
    _resetOrderStore(false);
    seedDeterministicOrders();
    const januaryOrder = listOrders()[0];
    januaryOrder.orderStatus = 'delivered';
    januaryOrder.deliveryDate = '2026-02-02';
    const summary = buildAnalyticsOrderSummary(listOrders(), [], '2026-02-01', '2026-02-28', new Date('2026-03-15T12:00:00.000Z'));
    expect(summary.salesTrendData).toEqual([
      { month: '2026-02', sales: 500, orders: 3, grossOrderValue: 500, grossSales: 200, cancelledOrders: 1, nonCancelledOrders: 2 },
    ]);
  });

  it('zero-fills a selected calendar range and includes the current month', () => {
    _resetOrderStore(false);
    seedDeterministicOrders();
    const now = new Date('2026-03-15T12:00:00.000Z');
    const dashboardOrders = listOrders();
    dashboardOrders[0].orderStatus = 'delivered';
    dashboardOrders[0].deliveryDate = '2026-02-20';

    expect(buildDashboardMonthlySalesTrend(dashboardOrders, '6M', now)).toEqual([
      { month: '2025-10', transactionCount: 0, cancelledTransactionCount: 0, nonCancelledTransactionCount: 0, grossOrderValue: 0, grossSales: 0 },
      { month: '2025-11', transactionCount: 0, cancelledTransactionCount: 0, nonCancelledTransactionCount: 0, grossOrderValue: 0, grossSales: 0 },
      { month: '2025-12', transactionCount: 0, cancelledTransactionCount: 0, nonCancelledTransactionCount: 0, grossOrderValue: 0, grossSales: 0 },
      { month: '2026-01', transactionCount: 1, cancelledTransactionCount: 0, nonCancelledTransactionCount: 1, grossOrderValue: 200, grossSales: 0 },
      { month: '2026-02', transactionCount: 2, cancelledTransactionCount: 1, nonCancelledTransactionCount: 1, grossOrderValue: 300, grossSales: 200 },
      { month: '2026-03', transactionCount: 0, cancelledTransactionCount: 0, nonCancelledTransactionCount: 0, grossOrderValue: 0, grossSales: 0 },
    ]);
    expect(buildDashboardMonthlySalesTrend(dashboardOrders, 'ALL', now)).toEqual([
      { month: '2026-01', transactionCount: 1, cancelledTransactionCount: 0, nonCancelledTransactionCount: 1, grossOrderValue: 200, grossSales: 0 },
      { month: '2026-02', transactionCount: 2, cancelledTransactionCount: 1, nonCancelledTransactionCount: 1, grossOrderValue: 300, grossSales: 200 },
      { month: '2026-03', transactionCount: 0, cancelledTransactionCount: 0, nonCancelledTransactionCount: 0, grossOrderValue: 0, grossSales: 0 },
    ]);
  });

  it('groups annual purchases by material type and supplier with stable totals', () => {
    const products = [
      { id: 'glass-1', name: 'Glass', category: 'glass' as const, unit: 'sheet', stock: 0, price: 100, threshold: 5, status: 'active' as const, sku: 'G-1' },
      { id: 'alum-1', name: 'Aluminum', category: 'aluminum' as const, unit: 'length', stock: 0, price: 50, threshold: 5, status: 'active' as const, sku: 'A-1' },
    ];
    const movements = [
      { id: 'm1', productId: 'glass-1', type: 'inbound' as const, quantity: 10, unitCost: 100, referenceNo: 'PO-1', supplier: 'Supplier A', occurredAt: '2026-01-01T00:00:00.000Z', createdBy: 'system' },
      { id: 'm2', productId: 'glass-1', type: 'inbound' as const, quantity: 4, unitCost: 100, referenceNo: 'PO-2', supplier: 'Supplier B', occurredAt: '2026-02-01T00:00:00.000Z', createdBy: 'system' },
      { id: 'm3', productId: 'alum-1', type: 'inbound' as const, quantity: 6, unitCost: 50, referenceNo: 'PO-3', supplier: 'Supplier A', occurredAt: '2026-03-01T00:00:00.000Z', createdBy: 'system' },
      { id: 'm4', productId: 'glass-1', type: 'outbound' as const, quantity: 9, referenceNo: 'SO-1', occurredAt: '2026-03-01T00:00:00.000Z', createdBy: 'system' },
    ];

    expect(buildAnnualPurchaseSummary(movements, products, 2026)).toEqual([
      { materialType: 'aluminum', supplier: 'Supplier A', productId: 'alum-1', productName: 'Aluminum', sku: 'A-1', unit: 'length', transactionCount: 1, totalQuantity: 6, totalCost: 300, unpricedReceiptCount: 0, unpricedQuantity: 0 },
      { materialType: 'glass', supplier: 'Supplier A', productId: 'glass-1', productName: 'Glass', sku: 'G-1', unit: 'sheet', transactionCount: 1, totalQuantity: 10, totalCost: 1000, unpricedReceiptCount: 0, unpricedQuantity: 0 },
      { materialType: 'glass', supplier: 'Supplier B', productId: 'glass-1', productName: 'Glass', sku: 'G-1', unit: 'sheet', transactionCount: 1, totalQuantity: 4, totalCost: 400, unpricedReceiptCount: 0, unpricedQuantity: 0 },
    ]);
  });

  it('reports receipt costs only when unit cost was recorded', () => {
    const products = [{ id: 'p', name: 'Item', category: 'glass' as const, unit: 'sheet', stock: 0, price: 999, threshold: 1, status: 'active' as const, sku: 'P' }];
    const rows = buildAnnualPurchaseSummary([{ id: 'u', productId: 'p', type: 'inbound', quantity: 3, referenceNo: 'PO-U', supplier: 'S', occurredAt: '2026-01-01T00:00:00.000Z', createdBy: 'test' }], products, 2026);
    expect(rows[0]).toMatchObject({ productId: 'p', productName: 'Item', sku: 'P', unit: 'sheet', totalCost: 0, unpricedReceiptCount: 1, unpricedQuantity: 3 });
  });

  it('keeps product-level purchase groups distinct across pages for the same material and supplier', () => {
    const products = [
      { id: 'G-1', name: 'Clear glass', category: 'glass' as const, unit: 'sheet', stock: 0, price: 100, threshold: 1, status: 'active' as const, sku: 'GL-1' },
      { id: 'G-2', name: 'Tempered glass', category: 'glass' as const, unit: 'sheet', stock: 0, price: 200, threshold: 1, status: 'active' as const, sku: 'GL-2' },
    ];
    const movements = products.map((product, index) => ({
      id: `purchase-${index}`, productId: product.id, type: 'inbound' as const, quantity: index + 1,
      unitCost: 100, referenceNo: `PO-${index}`, supplier: 'Same Supplier',
      occurredAt: `2026-01-0${index + 1}T00:00:00.000Z`, createdBy: 'test',
    }));
    const rows = buildAnnualPurchaseSummary(movements, products, 2026);
    const first = paginateAnnualPurchaseSummary(rows, 1, null);
    const second = paginateAnnualPurchaseSummary(rows, 1, first.page.nextCursor);
    expect(first.rows.map((row) => row.productId)).toEqual(['G-1']);
    expect(first.page.nextCursor).toEqual({ materialType: 'glass', supplier: 'Same Supplier', productId: 'G-1' });
    expect(second.rows.map((row) => row.productId)).toEqual(['G-2']);
    expect(second.page.nextCursor).toBeNull();
  });

  it('classifies monthly movement as fast or slow with deterministic threshold logic', () => {
    expect(classifyMovement([
      { month: '2026-01', quantity: 12 },
      { month: '2026-02', quantity: 8 },
    ], 10)).toEqual([
      { month: '2026-01', quantity: 12, classification: 'fast_moving' },
      { month: '2026-02', quantity: 8, classification: 'slow_moving' },
    ]);
  });

  it('classifies product movement within an inclusive UTC date range, includes zero-activity items, and ignores inbound receipts', () => {
    const products = [
      { id: 'P1', sku: 'S-1', name: 'Glass', category: 'glass' as const, unit: 'sheet', stock: 10, price: 100, threshold: 2, status: 'active' as const },
      { id: 'P2', sku: 'S-2', name: 'Aluminum', category: 'aluminum' as const, unit: 'length', stock: 2, price: 100, threshold: 2, status: 'active' as const },
      { id: 'P3', sku: 'S-3', name: 'Unused', category: 'glass' as const, unit: 'sheet', stock: 0, price: 100, threshold: 2, status: 'discontinued' as const },
    ];
    const movements = [
      { id: 'M1', productId: 'P1', type: 'outbound' as const, quantity: 6, referenceNo: 'SO-1', occurredAt: '2026-03-01T00:30:00+02:00', createdBy: 'test' },
      { id: 'M2', productId: 'P1', type: 'outbound' as const, quantity: 1, referenceNo: 'SO-2', occurredAt: '2026-02-10T00:00:00.000Z', createdBy: 'test' },
      { id: 'M3', productId: 'P1', type: 'inbound' as const, quantity: 99, referenceNo: 'PO-1', occurredAt: '2026-02-11T00:00:00.000Z', createdBy: 'test' },
      { id: 'M4', productId: 'P2', type: 'outbound' as const, quantity: 4, referenceNo: 'SO-3', occurredAt: '2026-03-01T00:00:00.000Z', createdBy: 'test' },
    ];

    expect(buildItemMovementClassification(movements, products, '2026-02-10', '2026-02-28', 5)).toEqual([
      { productId: 'P2', name: 'Aluminum', sku: 'S-2', category: 'aluminum', unit: 'length', status: 'active', quantity: 0, threshold: 5, currentStock: 2, reorderPoint: 2, availabilityStatus: 'low_stock', classification: 'slow_moving' },
      { productId: 'P1', name: 'Glass', sku: 'S-1', category: 'glass', unit: 'sheet', status: 'active', quantity: 7, threshold: 5, currentStock: 10, reorderPoint: 2, availabilityStatus: 'adequate', classification: 'fast_moving' },
      { productId: 'P3', name: 'Unused', sku: 'S-3', category: 'glass', unit: 'sheet', status: 'discontinued', quantity: 0, threshold: 5, currentStock: 0, reorderPoint: 2, availabilityStatus: 'out_of_stock', classification: 'slow_moving' },
    ]);
  });

  it('groups monthly inbound and outbound stock movement by product unit', () => {
    const products = [
      { id: 'pcs', sku: 'P1', name: 'Piece', category: 'aluminum' as const, unit: 'pcs', stock: 2, price: 1, threshold: 1, status: 'active' as const },
      { id: 'sqm', sku: 'P2', name: 'Glass', category: 'glass' as const, unit: 'sqm', stock: 2, price: 1, threshold: 1, status: 'active' as const },
    ];
    const movements = [
      { id: 'before', productId: 'pcs', type: 'outbound' as const, quantity: 99, referenceNo: 'SO-BEFORE', occurredAt: '2025-12-31T23:59:59.999Z', createdBy: 'test' },
      { id: 'in-pcs', productId: 'pcs', type: 'inbound' as const, quantity: 10, referenceNo: 'PO-PCS', occurredAt: '2026-01-15T12:00:00.000Z', createdBy: 'test' },
      { id: 'out-pcs', productId: 'pcs', type: 'outbound' as const, quantity: 3, referenceNo: 'SO-PCS', occurredAt: '2026-02-15T12:00:00.000Z', createdBy: 'test' },
      { id: 'in-sqm', productId: 'sqm', type: 'inbound' as const, quantity: 5, referenceNo: 'PO-SQM', occurredAt: '2026-02-20T12:00:00.000Z', createdBy: 'test' },
      { id: 'out-sqm', productId: 'sqm', type: 'outbound' as const, quantity: 7, referenceNo: 'SO-SQM', occurredAt: '2026-02-21T12:00:00.000Z', createdBy: 'test' },
      { id: 'after', productId: 'pcs', type: 'inbound' as const, quantity: 99, referenceNo: 'PO-AFTER', occurredAt: '2026-04-01T00:00:00.000Z', createdBy: 'test' },
    ];

    expect(buildMonthlyStockMovementByUnit(movements, products, new Date('2026-01-01T00:00:00.000Z'), new Date('2026-04-01T00:00:00.000Z'))).toEqual({
      period: { startMonth: '2026-01', endMonth: '2026-03', months: 3 },
      months: ['2026-01', '2026-02', '2026-03'],
      units: ['pcs', 'sqm'],
      rows: [
        { month: '2026-01', unit: 'pcs', inboundQuantity: 10, outboundQuantity: 0, inboundMovementCount: 1, outboundMovementCount: 0 },
        { month: '2026-01', unit: 'sqm', inboundQuantity: 0, outboundQuantity: 0, inboundMovementCount: 0, outboundMovementCount: 0 },
        { month: '2026-02', unit: 'pcs', inboundQuantity: 0, outboundQuantity: 3, inboundMovementCount: 0, outboundMovementCount: 1 },
        { month: '2026-02', unit: 'sqm', inboundQuantity: 5, outboundQuantity: 7, inboundMovementCount: 1, outboundMovementCount: 1 },
        { month: '2026-03', unit: 'pcs', inboundQuantity: 0, outboundQuantity: 0, inboundMovementCount: 0, outboundMovementCount: 0 },
        { month: '2026-03', unit: 'sqm', inboundQuantity: 0, outboundQuantity: 0, inboundMovementCount: 0, outboundMovementCount: 0 },
      ],
    });
  });

  it('clips a current-month movement window at now and excludes future-dated movement rows', () => {
    const now = new Date('2026-02-15T12:00:00.000Z');
    const startAt = new Date('2026-01-01T00:00:00.000Z');
    const endAt = new Date(now.getTime() + 2);
    const products = [{ id: 'P', sku: 'S', name: 'Piece', category: 'aluminum' as const, unit: 'pcs', stock: 1, price: 1, threshold: 1, status: 'active' as const }];
    const movements = [
      { id: 'jan', productId: 'P', type: 'inbound' as const, quantity: 1, referenceNo: 'PO-1', occurredAt: '2026-01-15T00:00:00.000Z', createdBy: 'test' },
      { id: 'now', productId: 'P', type: 'outbound' as const, quantity: 2, referenceNo: 'SO-1', occurredAt: now.toISOString(), createdBy: 'test' },
      { id: 'future', productId: 'P', type: 'outbound' as const, quantity: 99, referenceNo: 'SO-2', occurredAt: '2026-02-15T12:00:00.001Z', createdBy: 'test' },
    ];
    const report = buildMonthlyStockMovementByUnit(movements, products, startAt, endAt, now);
    expect(report.period).toEqual({ startMonth: '2026-01', endMonth: '2026-02', months: 2 });
    expect(report.rows).toEqual([
      { month: '2026-01', unit: 'pcs', inboundQuantity: 1, outboundQuantity: 0, inboundMovementCount: 1, outboundMovementCount: 0 },
      { month: '2026-02', unit: 'pcs', inboundQuantity: 0, outboundQuantity: 2, inboundMovementCount: 0, outboundMovementCount: 1 },
    ]);
  });

  it('paginates product movement with full-set classification totals', () => {
    const rows = [
      { productId: 'P1', name: 'Alpha', sku: 'A', category: 'glass' as const, unit: 'sheet', status: 'active' as const, quantity: 8, threshold: 5, currentStock: 8, reorderPoint: 5, availabilityStatus: 'adequate' as const, classification: 'fast_moving' as const },
      { productId: 'P2', name: 'Beta', sku: 'B', category: 'aluminum' as const, unit: 'length', status: 'active' as const, quantity: 0, threshold: 5, currentStock: 0, reorderPoint: 5, availabilityStatus: 'out_of_stock' as const, classification: 'slow_moving' as const },
      { productId: 'P3', name: 'Gamma', sku: 'C', category: 'glass' as const, unit: 'sheet', status: 'active' as const, quantity: 2, threshold: 5, currentStock: 2, reorderPoint: 5, availabilityStatus: 'low_stock' as const, classification: 'slow_moving' as const },
    ];
    const first = paginateItemMovement(rows, 2, null);
    expect(first.rows.map((row) => row.productId)).toEqual(['P1', 'P2']);
    expect(first.summary).toEqual({ productCount: 3, fastMovingCount: 1, slowMovingCount: 2, outboundByUnit: [{ unit: 'sheet', quantity: 10 }] });
    expect(first.page).toMatchObject({ totalCount: 3, hasMore: true, nextCursor: { name: 'Beta', productId: 'P2' } });
    const second = paginateItemMovement(rows, 2, first.page.nextCursor);
    expect(second.rows.map((row) => row.productId)).toEqual(['P3']);
    expect(second.page).toMatchObject({ totalCount: 3, hasMore: false, nextCursor: null });
  });

  it('builds UTC-complete-month demand, excludes non-delivered orders, and assesses current policy', () => {
    _resetOrderStore(false);
    const product = { id: 'P1', sku: 'S-1', name: 'Part', category: 'glass' as const, unit: 'sheet', stock: 4, price: 99, threshold: 5, status: 'active' as const };
    const makeSale = (referenceNumber: string, createdAt: string, orderStatus: 'delivered' | 'processing' | 'in_transit' | 'cancelled', quantity: number) => {
      const order = createOrder({ referenceNumber, customerName: 'Customer', customerPhone: '1', deliveryAddress: 'x', deliveryDate: createdAt.slice(0, 10), items: [{ productId: 'P1', name: 'Part', quantity, unitPrice: 1 }] });
      order.createdAt = createdAt;
      order.orderStatus = orderStatus;
    };
    makeSale('F-0', '2026-04-10T00:00:00.000Z', 'delivered', 2);
    makeSale('F-1', '2026-04-30T23:30:00-02:00', 'delivered', 2); // UTC May
    makeSale('F-2', '2026-05-10T00:00:00.000Z', 'delivered', 3);
    makeSale('F-3', '2026-06-10T00:00:00.000Z', 'delivered', 4);
    makeSale('F-4', '2026-06-12T00:00:00.000Z', 'cancelled', 20);
    makeSale('F-5', '2026-06-13T00:00:00.000Z', 'processing', 20);
    makeSale('F-6', '2026-06-14T00:00:00.000Z', 'in_transit', 20);
    const result = buildDemandForecast(listOrders(), [product], 3, new Date('2026-07-01T00:00:00.000Z'));
    const forecast = result.products[0];
    expect(forecast.history).toEqual([{ month: '2026-04', quantity: 2 }, { month: '2026-05', quantity: 5 }, { month: '2026-06', quantity: 4 }]);
    expect(forecast.forecastQuantity).toBe(3.23);
    expect(forecast.policyAssessment).toBe('below_reorder_point');
    expect(forecast.recommendedOrderQuantity).toBe(5);
  });

  it('reports current-month-to-date delivered sales separately from complete-month forecast history', () => {
    _resetOrderStore(false);
    const product = { id: 'P1', sku: 'S-1', name: 'Part', category: 'glass' as const, unit: 'sheet', stock: 4, price: 99, threshold: 5, status: 'active' as const };
    const makeSale = (referenceNumber: string, createdAt: string, orderStatus: 'delivered' | 'cancelled' | 'processing', quantity: number) => {
      const order = createOrder({ referenceNumber, customerName: 'Customer', customerPhone: '1', deliveryAddress: 'x', deliveryDate: createdAt.slice(0, 10), items: [{ productId: 'P1', name: 'Part', quantity, unitPrice: 1 }] });
      order.createdAt = createdAt;
      order.orderStatus = orderStatus;
    };
    makeSale('MTD-1', '2026-08-10T00:00:00.000Z', 'delivered', 2);
    makeSale('MTD-2', '2026-09-10T00:00:00.000Z', 'delivered', 3);
    makeSale('MTD-3', '2026-10-10T00:00:00.000Z', 'delivered', 4);
    makeSale('MTD-4', '2026-11-10T00:00:00.000Z', 'delivered', 5);
    makeSale('MTD-5', '2026-11-11T00:00:00.000Z', 'cancelled', 50);
    makeSale('MTD-6', '2026-11-12T00:00:00.000Z', 'processing', 40);
    makeSale('MTD-7', '2026-11-30T13:00:00.000Z', 'delivered', 30);

    const result = buildDemandForecast(listOrders(), [product], 3, new Date('2026-11-30T12:00:00.000Z'));
    expect(result.products[0].history).toEqual([
      { month: '2026-08', quantity: 2 }, { month: '2026-09', quantity: 3 }, { month: '2026-10', quantity: 4 },
    ]);
    expect(result.products[0].currentMonthToDateQuantity).toBe(5);
  });

  it('withholds forecasts for unmapped legacy units and applies explicit display mappings', () => {
    _resetOrderStore(false);
    const products = [
      { id: 'unknown', sku: 'U-1', name: 'Legacy Pack', category: 'accessory' as const, unit: 'legacy-pack', stock: 10, price: 1, threshold: 2, status: 'active' as const },
      { id: 'discrete', sku: 'D-1', name: 'Custom Piece', category: 'accessory' as const, unit: 'carton', unitKind: 'discrete' as const, stock: 10, price: 1, threshold: 2, status: 'active' as const },
      { id: 'continuous', sku: 'C-1', name: 'Custom Length', category: 'accessory' as const, unit: 'strip', unitKind: 'continuous' as const, stock: 10, price: 1, threshold: 2, status: 'active' as const },
      { id: 'standard', sku: 'S-1', name: 'Standard Pieces', category: 'accessory' as const, unit: 'pcs', stock: 10, price: 1, threshold: 2, status: 'active' as const },
    ];
    for (const [index, month] of ['2026-04', '2026-05', '2026-06'].entries()) {
      const order = createOrder({
        referenceNumber: `UNIT-MAP-${index}`,
        customerName: 'Customer', customerPhone: '1', deliveryAddress: 'x', deliveryDate: `${month}-10`,
        items: products.map((product) => ({ productId: product.id, name: product.name, quantity: index + 1, unitPrice: 1 })),
      });
      order.createdAt = `${month}-10T00:00:00.000Z`;
      order.orderStatus = 'delivered';
    }

    const report = buildDemandForecast(listOrders(), products, 3, new Date('2026-07-01T00:00:00.000Z'));
    const byId = new Map(report.products.map((product) => [product.productId, product]));
    expect(byId.get('unknown')).toMatchObject({ status: 'unit_classification_required', forecastQuantity: null, recommendedOrderQuantity: null });
    expect(byId.get('discrete')).toMatchObject({ status: 'available', unitKind: 'discrete', forecastQuantity: 1.81 });
    expect(roundForecastQuantityForDisplay(byId.get('discrete')!.forecastQuantity!, 'carton', byId.get('discrete')!.unitKind)).toBe(2);
    expect(byId.get('continuous')).toMatchObject({ status: 'available', unitKind: 'continuous', forecastQuantity: 1.81 });
    expect(roundForecastQuantityForDisplay(byId.get('continuous')!.forecastQuantity!, 'strip', byId.get('continuous')!.unitKind)).toBe(1.81);
    expect(byId.get('standard')).toMatchObject({ status: 'available', unitKind: 'discrete', forecastQuantity: 1.81 });
    expect(report.summary).toMatchObject({ availableForecasts: 3, insufficientHistory: 0, unitClassificationRequired: 1 });
  });

  it('keeps current low-stock status when a product has insufficient forecast history', () => {
    const lowStockProduct = { id: 'sparse-low', sku: 'SL', name: 'Sparse Low', category: 'glass' as const, unit: 'sheet', stock: 1, price: 50, threshold: 2, status: 'active' as const };
    const adequateStockProduct = { id: 'sparse-adequate', sku: 'SA', name: 'Sparse Adequate', category: 'glass' as const, unit: 'sheet', stock: 4, price: 50, threshold: 2, status: 'active' as const };
    const result = buildDemandForecast([], [lowStockProduct, adequateStockProduct], 12, new Date('2026-07-01T00:00:00.000Z'));
    expect(result.products[0]).toMatchObject({ positiveMonths: 0, forecastQuantity: null, status: 'insufficient_history', recommendedOrderQuantity: null, policyAssessment: 'below_reorder_point' });
    expect(result.products[1]).toMatchObject({ positiveMonths: 0, forecastQuantity: null, status: 'insufficient_history', recommendedOrderQuantity: null, policyAssessment: 'insufficient_history' });
    expect(result.products[0].history).toHaveLength(12);
    expect(result.summary).toMatchObject({ productCount: 2, availableForecasts: 0, insufficientHistory: 2, belowReorderPoint: 1, recommendedOrderQuantity: 0 });
  });

  it('backtests one-month-ahead SES without using the target month in its own forecast', () => {
    _resetOrderStore(false);
    const makeSale = (referenceNumber: string, createdAt: string, orderStatus: 'delivered' | 'processing' | 'cancelled', quantity: number) => {
      const order = createOrder({ referenceNumber, customerName: 'Customer', customerPhone: '1', deliveryAddress: 'x', deliveryDate: createdAt.slice(0, 10), items: [{ productId: 'P1', name: 'Part', quantity, unitPrice: 1 }] });
      order.createdAt = createdAt;
      order.orderStatus = orderStatus;
    };
    makeSale('BT-1', '2026-06-10T00:00:00.000Z', 'delivered', 10);
    makeSale('BT-2', '2026-07-10T00:00:00.000Z', 'delivered', 20);
    makeSale('BT-3', '2026-08-10T00:00:00.000Z', 'delivered', 30);
    makeSale('BT-4', '2026-09-10T00:00:00.000Z', 'delivered', 50);
    makeSale('BT-5', '2026-10-10T00:00:00.000Z', 'delivered', 40);
    makeSale('BT-6', '2026-10-11T00:00:00.000Z', 'cancelled', 100);
    makeSale('BT-7', '2026-10-12T00:00:00.000Z', 'processing', 100);

    const result = buildDemandForecastBacktest(listOrders(), 'P1', 2, 3, new Date('2026-11-01T00:00:00.000Z'));
    expect(result).toMatchObject({ salesDateBasis: 'delivered_order_created_month_utc', alpha: 0.3, historyMonths: 3, minimumPositiveMonths: 3 });
    expect(result.periods).toEqual([
      { month: '2026-09', positiveHistoryMonths: 3, forecastQuantity: 18.1, actualQuantity: 50, absoluteError: 31.9, previousMonthForecastQuantity: 30, previousMonthAbsoluteError: 20 },
      { month: '2026-10', positiveHistoryMonths: 3, forecastQuantity: 31.1, actualQuantity: 40, absoluteError: 8.9, previousMonthForecastQuantity: 50, previousMonthAbsoluteError: 10 },
    ]);
    expect(result.summary).toEqual({
      evaluatedMonths: 2,
      totalActualQuantity: 90,
      meanAbsoluteError: 20.4,
      weightedAbsolutePercentageError: 45.33,
      previousMonthBaseline: { meanAbsoluteError: 15, weightedAbsolutePercentageError: 33.33 },
    });

    const fromMonthlyHistory = buildDemandForecastBacktestFromMonthlyHistory('P1', [
      { month: '2026-06', quantity: 10 }, { month: '2026-07', quantity: 20 }, { month: '2026-08', quantity: 30 },
      { month: '2026-09', quantity: 50 }, { month: '2026-10', quantity: 40 },
    ], 2, 3, new Date('2026-11-01T00:00:00.000Z'));
    expect(fromMonthlyHistory).toEqual(result);

    const changedTargetOnly = buildDemandForecastBacktestFromMonthlyHistory('P1', [
      { month: '2026-06', quantity: 10 }, { month: '2026-07', quantity: 20 }, { month: '2026-08', quantity: 30 },
      { month: '2026-09', quantity: 999 }, { month: '2026-10', quantity: 40 },
    ], 2, 3, new Date('2026-11-01T00:00:00.000Z'));
    expect(changedTargetOnly.periods[0].forecastQuantity).toBe(result.periods[0].forecastQuantity);
    expect(changedTargetOnly.periods[0].previousMonthForecastQuantity).toBe(result.periods[0].previousMonthForecastQuantity);
    expect(changedTargetOnly.periods[0].actualQuantity).toBe(999);
    expect(changedTargetOnly.periods[0].previousMonthAbsoluteError).toBe(969);

    const changedFutureOnly = buildDemandForecastBacktestFromMonthlyHistory('P1', [
      { month: '2026-06', quantity: 10 }, { month: '2026-07', quantity: 20 }, { month: '2026-08', quantity: 30 },
      { month: '2026-09', quantity: 50 }, { month: '2026-10', quantity: 999 },
    ], 2, 3, new Date('2026-11-01T00:00:00.000Z'));
    expect(changedFutureOnly.periods[0].forecastQuantity).toBe(result.periods[0].forecastQuantity);
  });

  it('excludes explicitly simulated records from analytics and dashboard summaries', () => {
    _resetOrderStore(false);
    const makeSale = (referenceNumber: string, quantity: number, isSimulated = false) => {
      const order = createOrder({ referenceNumber, customerName: 'Test', customerPhone: '', deliveryAddress: '', deliveryDate: '2026-06-15', items: [{ productId: 'P1', name: 'Part', quantity, unitPrice: 10 }] });
      order.createdAt = '2026-06-15T12:00:00.000Z';
      order.orderStatus = 'delivered';
      if (isSimulated) order.isSimulated = true;
    };
    makeSale('REAL-1', 2);
    makeSale('SIM-1', 100, true);
    const product = { id: 'P1', sku: 'S-1', name: 'Part', category: 'glass' as const, unit: 'sheet', stock: 3, price: 10, threshold: 5, status: 'active' as const };

    const analytics = buildAnalyticsOrderSummary(listOrders(), [product], undefined, undefined, new Date('2026-07-01T00:00:00.000Z'));
    expect(analytics.totalOrderCount).toBe(1);
    expect(analytics.orderedQuantities).toEqual({ P1: 2 });
    expect(analytics.priceComparisonByProduct[0]?.quantitySold).toBe(2);
    expect(buildDashboardMonthlySalesTrend(listOrders()).find((row) => row.month === '2026-06')?.transactionCount).toBe(1);
    expect(buildMonthlySalesTrend(listOrders()).find((row) => row.month === '2026-06')?.transactionCount).toBe(1);
    expect(buildDashboardOrderSummary(listOrders(), [product]).orderStatusCounts).toEqual([{ status: 'delivered', count: 1 }]);
  });

  it('excludes simulated delivered orders from forecast history and backtest errors', () => {
    _resetOrderStore(false);
    const makeSale = (referenceNumber: string, createdAt: string, quantity: number, simulated = false) => {
      const order = createOrder({ referenceNumber, customerName: 'Customer', customerPhone: '1', deliveryAddress: 'x', deliveryDate: createdAt.slice(0, 10), items: [{ productId: 'P1', name: 'Part', quantity, unitPrice: 1 }] });
      order.createdAt = createdAt;
      order.orderStatus = 'delivered';
      if (simulated) Object.assign(order, { isSimulated: true });
    };
    makeSale('AUTH-1', '2026-06-10T00:00:00.000Z', 1);
    makeSale('AUTH-2', '2026-07-10T00:00:00.000Z', 2);
    makeSale('AUTH-3', '2026-08-10T00:00:00.000Z', 3);
    makeSale('SIM-1', '2026-06-11T00:00:00.000Z', 100, true);
    makeSale('SIM-2', '2026-07-11T00:00:00.000Z', 200, true);
    makeSale('SIM-3', '2026-08-11T00:00:00.000Z', 300, true);
    makeSale('SIM-4', '2026-09-11T00:00:00.000Z', 900, true);

    const product = { id: 'P1', sku: 'S-1', name: 'Part', category: 'glass' as const, unit: 'sheet', stock: 4, price: 99, threshold: 5, status: 'active' as const };
    const forecast = buildDemandForecast(listOrders(), [product], 3, new Date('2026-09-01T00:00:00.000Z')).products[0];
    expect(forecast.history).toEqual([{ month: '2026-06', quantity: 1 }, { month: '2026-07', quantity: 2 }, { month: '2026-08', quantity: 3 }]);
    expect(forecast.forecastQuantity).toBe(1.81);

    const backtest = buildDemandForecastBacktest(listOrders(), 'P1', 1, 3, new Date('2026-10-01T00:00:00.000Z'));
    expect(backtest.periods).toEqual([{
      month: '2026-09', positiveHistoryMonths: 3, forecastQuantity: 1.81, actualQuantity: 0, absoluteError: 1.81,
      previousMonthForecastQuantity: 3, previousMonthAbsoluteError: 3,
    }]);
  });

  it('does not report a backtest accuracy score when no test month has enough prior sales history', () => {
    const result = buildDemandForecastBacktestFromMonthlyHistory('P1', [], 2, 3, new Date('2026-11-01T00:00:00.000Z'));
    expect(result.periods.every((period) => period.forecastQuantity === null && period.absoluteError === null)).toBe(true);
    expect(result.summary).toEqual({
      evaluatedMonths: 0,
      totalActualQuantity: 0,
      meanAbsoluteError: null,
      weightedAbsolutePercentageError: null,
      previousMonthBaseline: { meanAbsoluteError: null, weightedAbsolutePercentageError: null },
    });
  });

  it('returns unavailable WAPE when all eligible target actuals sum to zero', () => {
    const result = buildDemandForecastBacktestFromMonthlyHistory('P1', [
      { month: '2026-06', quantity: 1 },
      { month: '2026-07', quantity: 1 },
      { month: '2026-08', quantity: 1 },
      { month: '2026-09', quantity: 0 },
    ], 1, 3, new Date('2026-10-01T00:00:00.000Z'));

    expect(result.periods[0]).toMatchObject({
      month: '2026-09',
      forecastQuantity: 1,
      actualQuantity: 0,
      absoluteError: 1,
      previousMonthForecastQuantity: 1,
      previousMonthAbsoluteError: 1,
    });
    expect(result.summary).toEqual({
      evaluatedMonths: 1,
      totalActualQuantity: 0,
      meanAbsoluteError: 1,
      weightedAbsolutePercentageError: null,
      previousMonthBaseline: { meanAbsoluteError: 1, weightedAbsolutePercentageError: null },
    });
  });

  it('paginates only forecast rows with sufficient history using a stable name/id cursor', () => {
    const products = [
      { id: 'P2', sku: 'S-2', name: 'Alpha', category: 'glass' as const, unit: 'sheet', stock: 5, price: 10, threshold: 1, status: 'active' as const },
      { id: 'P1', sku: 'S-1', name: 'Alpha', category: 'glass' as const, unit: 'sheet', stock: 5, price: 10, threshold: 1, status: 'active' as const },
      { id: 'P3', sku: 'S-3', name: 'Zulu', category: 'glass' as const, unit: 'sheet', stock: 5, price: 10, threshold: 1, status: 'active' as const },
    ];
    const report = buildDemandForecast([], products, 3, new Date('2026-07-01T00:00:00.000Z'));
    const withAvailableRows = {
      ...report,
      products: report.products.map((product) => product.productId === 'P3'
        ? product
        : { ...product, forecastQuantity: 1, status: 'available' as const }),
    };

    const first = paginateDemandForecast(withAvailableRows, 1);
    expect(first.products.map((product) => product.productId)).toEqual(['P1']);
    expect(first.page).toMatchObject({ totalCount: 2, hasMore: true, nextCursor: { name: 'Alpha', productId: 'P1' } });
    const second = paginateDemandForecast(withAvailableRows, 1, first.page.nextCursor);
    expect(second.products.map((product) => product.productId)).toEqual(['P2']);
    expect(second.page).toMatchObject({ totalCount: 2, hasMore: false, nextCursor: null });
    expect(() => paginateDemandForecast(withAvailableRows, 0)).toThrow('limit must be an integer between 1 and 100');
  });

  it('forecasts the next quantity using simple exponential smoothing and validates alpha', () => {
    expect(simpleExponentialSmoothingForecast([10])).toEqual({ alpha: 0.3, forecast: 10 });
    expect(simpleExponentialSmoothingForecast([10, 20])).toEqual({ alpha: 0.3, forecast: 13 });
    expect(simpleExponentialSmoothingForecast([10, 20, 30], 0.5)).toEqual({ alpha: 0.5, forecast: 22.5 });
    expect(simpleExponentialSmoothingForecast([10, 20, 30])).toEqual({ alpha: 0.3, forecast: 18.1 });
    expect(() => simpleExponentialSmoothingForecast([1, 2, 3], 0)).toThrow('alpha must be greater than 0 and less than or equal to 1');
  });
});

describe('analytics routes', () => {
  let app: Hono;

  beforeEach(async () => {
    _resetUserStore();
    _resetOrderStore(false);
    _resetInventoryStore(false);
    seedDeterministicOrders();
    await seedDeterministicInventory();
    app = buildApp();
    await seedUser(ADMIN, 'admin');
    await seedUser(STAFF, 'staff');
  });

  it('restricts Analytics page endpoints to admins while preserving staff Dashboard access', async () => {
    expect((await app.request('/analytics/orders/summary')).status).toBe(401);

    const staffToken = await login(app, STAFF);
    const staffHeaders = { authorization: 'Bearer ' + staffToken };
    const adminToken = await login(app, ADMIN);
    const adminOnlyEndpoints: Array<{ path: string; method?: string }> = [
      { path: '/analytics/orders/summary' },
      { path: '/analytics/demand-forecast/page' },
      { path: '/analytics/demand-forecast/backtest?productId=invalid' },
      { path: '/analytics/demand-forecast' },
      { path: '/analytics/purchases/page' },
      { path: '/analytics/purchases' },
      { path: '/analytics/movement' },
      { path: '/analytics/movement/monthly' },
      { path: '/analytics/movement/items' },
      { path: '/analytics/insights' },
      { path: '/analytics/forecast', method: 'POST' },
    ];
    for (const endpoint of adminOnlyEndpoints) {
      const response = await app.request(endpoint.path, { method: endpoint.method, headers: staffHeaders });
      expect(response.status, `${endpoint.method ?? 'GET'} ${endpoint.path}`).toBe(403);
    }

    const admin = await app.request('/analytics/orders/summary', {
      headers: { authorization: 'Bearer ' + adminToken },
    });
    expect(admin.status).toBe(200);

    const dashboardEndpoints = ['/analytics/dashboard-order-summary', '/analytics/sales-trends', '/analytics/recent-activity'];
    for (const path of dashboardEndpoints) {
      const response = await app.request(path, { headers: staffHeaders });
      expect(response.status, `staff Dashboard GET ${path}`).toBe(200);
    }
  });

  it('serves compact, date-filtered Analytics metrics from the authenticated endpoint', async () => {
    const anonymous = await app.request('/analytics/orders/summary');
    expect(anonymous.status).toBe(401);

    const token = await login(app, ADMIN);
    const headers = { authorization: 'Bearer ' + token };
    const res = await app.request('/analytics/orders/summary?fromDate=2026-01-20&toDate=2026-01-20', { headers });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      totalOrderCount: 1,
      averageOrderValue: 200,
      orderedQuantities: { 'GLS-1': 2 },
      salesTrendData: [{ month: '2026-01', sales: 200, orders: 1, grossOrderValue: 200, grossSales: 0, cancelledOrders: 0, nonCancelledOrders: 1 }],
    });

    expect((await app.request('/analytics/orders/summary?fromDate=2026-02-31', { headers })).status).toBe(400);
    expect((await app.request('/analytics/orders/summary?fromDate=2026-02-20&toDate=2026-01-20', { headers })).status).toBe(400);
  });

  it('serves compact order summary metrics from the authenticated analytics endpoint', async () => {
    const anonymous = await app.request('/analytics/dashboard-order-summary');
    expect(anonymous.status).toBe(401);

    const token = await login(app, ADMIN);
    const res = await app.request('/analytics/dashboard-order-summary', {
      headers: { authorization: 'Bearer ' + token },
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      activeOrderCount: 2,
      orderStatusCounts: [
        { status: 'cancelled', count: 1 },
        { status: 'processing', count: 2 },
      ],
      topItems: [
        { productId: 'ALU-1', quantity: 3 },
        { productId: 'GLS-1', quantity: 2 },
      ],
    });
  });

  it('returns deterministic sales trends from in-memory orders', async () => {
    const token = await login(app, ADMIN);
    const res = await app.request('/analytics/sales-trends', {
      headers: { authorization: 'Bearer ' + token },
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual([
      { month: '2026-01', transactionCount: 1, cancelledTransactionCount: 0, nonCancelledTransactionCount: 1, grossOrderValue: 200, grossSales: 0 },
      { month: '2026-02', transactionCount: 2, cancelledTransactionCount: 1, nonCancelledTransactionCount: 1, grossOrderValue: 300, grossSales: 0 },
    ]);
  });

  it('serves recent activity from real order and stock-movement records', async () => {
    const token = await login(app, ADMIN);
    const res = await app.request('/analytics/recent-activity?limit=20', {
      headers: { authorization: 'Bearer ' + token },
    });
    expect(res.status).toBe(200);
    const records = await res.json() as Array<{
      kind: string; occurredAt: string; referenceNumber: string; customerName?: string;
    }>;
    expect(records).toHaveLength(8);
    expect(records[0].referenceNumber).toBe('PO-AN-002');
    expect(records.some((record) => record.kind === 'order_recorded' && record.referenceNumber === 'SS-2026-01001')).toBe(true);
    expect(records.some((record) => record.kind === 'stock_movement' && record.referenceNumber === 'PO-AN-001')).toBe(true);
    expect(records.every((record) => Number.isFinite(Date.parse(record.occurredAt)))).toBe(true);
    expect(records.some((record) => record.customerName === 'John Construction')).toBe(false);
    expect((await app.request('/analytics/recent-activity?limit=0', {
      headers: { authorization: 'Bearer ' + token },
    })).status).toBe(400);
  });

  it('validates sales-trend range filters', async () => {
    const token = await login(app, ADMIN);
    const invalid = await app.request('/analytics/sales-trends?range=5Y', {
      headers: { authorization: 'Bearer ' + token },
    });
    expect(invalid.status).toBe(400);
    const valid = await app.request('/analytics/sales-trends?range=6M', {
      headers: { authorization: 'Bearer ' + token },
    });
    expect(valid.status).toBe(200);
    expect(await valid.json()).toHaveLength(6);
  });

  it('returns annual purchase totals at product and supplier detail', async () => {
    const token = await login(app, ADMIN);
    const res = await app.request('/analytics/purchases?year=2026', {
      headers: { authorization: 'Bearer ' + token },
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject([
      { materialType: 'aluminum', supplier: 'Supplier A', productName: 'Analytics Aluminum', sku: 'ALU-AN-01', unit: 'length', transactionCount: 1, totalQuantity: 6, totalCost: 300, unpricedReceiptCount: 0, unpricedQuantity: 0 },
      { materialType: 'glass', supplier: 'Supplier A', productName: 'Analytics Glass', sku: 'GLS-AN-01', unit: 'sheet', transactionCount: 1, totalQuantity: 10, totalCost: 1000, unpricedReceiptCount: 0, unpricedQuantity: 0 },
      { materialType: 'glass', supplier: 'Supplier B', productName: 'Analytics Glass', sku: 'GLS-AN-01', unit: 'sheet', transactionCount: 1, totalQuantity: 4, totalCost: 400, unpricedReceiptCount: 0, unpricedQuantity: 0 },
    ]);
  });

  it('returns cursor-paginated annual purchase groups with full-year totals', async () => {
    const token = await login(app, ADMIN);
    const first = await app.request('/analytics/purchases/page?year=2026&limit=2', { headers: { authorization: 'Bearer ' + token } });
    expect(first.status).toBe(200);
    const firstPage = await first.json() as { year: number; groups: Array<{ materialType: string; supplier: string }>; totalSpend: number; pricedReceiptCount: number; page: { limit: number; totalCount: number; hasMore: boolean; nextCursor: string | null } };
    expect(firstPage).toMatchObject({ year: 2026, totalSpend: 1700, pricedReceiptCount: 3 });
    expect(firstPage.page).toMatchObject({ limit: 2, totalCount: 3, hasMore: true });
    expect(firstPage.groups.map(({ materialType, supplier }) => [materialType, supplier])).toEqual([
      ['aluminum', 'Supplier A'], ['glass', 'Supplier A'],
    ]);
    expect(firstPage.page.nextCursor).toEqual(expect.any(String));

    const second = await app.request(`/analytics/purchases/page?year=2026&limit=2&cursor=${encodeURIComponent(firstPage.page.nextCursor!)}`, { headers: { authorization: 'Bearer ' + token } });
    expect(second.status).toBe(200);
    const secondPage = await second.json() as typeof firstPage;
    expect(secondPage.page).toMatchObject({ limit: 2, totalCount: 3, hasMore: false, nextCursor: null });
    expect(secondPage.groups.map(({ materialType, supplier }) => [materialType, supplier])).toEqual([['glass', 'Supplier B']]);

    expect((await app.request('/analytics/purchases/page?limit=101', { headers: { authorization: 'Bearer ' + token } })).status).toBe(400);
    expect((await app.request('/analytics/purchases/page?cursor=invalid!', { headers: { authorization: 'Bearer ' + token } })).status).toBe(400);
    const missingProductId = Buffer.from(JSON.stringify({ materialType: 'glass', supplier: 'Supplier A' })).toString('base64url');
    const oversizedProductId = Buffer.from(JSON.stringify({ materialType: 'glass', supplier: 'Supplier A', productId: 'x'.repeat(65) })).toString('base64url');
    expect((await app.request(`/analytics/purchases/page?cursor=${missingProductId}`, { headers: { authorization: 'Bearer ' + token } })).status).toBe(400);
    expect((await app.request(`/analytics/purchases/page?cursor=${oversizedProductId}`, { headers: { authorization: 'Bearer ' + token } })).status).toBe(400);
  });

  it('returns stable fast and slow movement classification', async () => {
    const token = await login(app, ADMIN);
    const res = await app.request('/analytics/movement?threshold=5', {
      headers: { authorization: 'Bearer ' + token },
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual([
      { month: '2026-02', quantity: 9, classification: 'fast_moving' },
    ]);
  });

  it('returns monthly inflows and outflows from stock movements grouped by unit', async () => {
    expect((await app.request('/analytics/movement/monthly?months=60')).status).toBe(401);
    const token = await login(app, ADMIN);
    const headers = { authorization: 'Bearer ' + token };
    const currentMonth = new Date().toISOString().slice(0, 7);
    const response = await app.request('/analytics/movement/monthly?months=60', { headers });
    expect(response.status).toBe(200);
    const body = await response.json() as {
      period: { startMonth: string; endMonth: string; months: number };
      months: string[];
      units: string[];
      rows: Array<{ month: string; unit: string; inboundQuantity: number; outboundQuantity: number }>;
    };
    expect(body.period.months).toBe(60);
    expect(body.period.endMonth).toBe(currentMonth);
    expect(body.months).toHaveLength(60);
    expect(body.units).toEqual(['length', 'sheet']);
    expect(body.rows.find((row) => row.month === '2026-01' && row.unit === 'length'))
      .toMatchObject({ inboundQuantity: 6, outboundQuantity: 0 });
    expect(body.rows.find((row) => row.month === '2026-02' && row.unit === 'length'))
      .toMatchObject({ inboundQuantity: 0, outboundQuantity: 2 });
    expect(body.rows.find((row) => row.month === '2026-01' && row.unit === 'sheet'))
      .toMatchObject({ inboundQuantity: 10, outboundQuantity: 0 });
    expect(body.rows.find((row) => row.month === '2026-02' && row.unit === 'sheet'))
      .toMatchObject({ inboundQuantity: 0, outboundQuantity: 7 });
    expect((await app.request('/analytics/movement/monthly?months=0', { headers })).status).toBe(400);
    expect((await app.request('/analytics/movement/monthly?months=61', { headers })).status).toBe(400);
  });

  it('returns paginated per-product movement for the selected date range', async () => {
    const token = await login(app, ADMIN);
    const headers = { authorization: 'Bearer ' + token };
    const first = await app.request('/analytics/movement/items?fromDate=2026-02-01&toDate=2026-02-28&threshold=5&limit=1', { headers });
    expect(first.status).toBe(200);
    const firstPage = await first.json() as {
      period: { fromDate: string | null; toDate: string | null };
      rows: Array<{ name: string; productId: string; quantity: number; classification: string }>;
      summary: { productCount: number; fastMovingCount: number; slowMovingCount: number; outboundByUnit: Array<{ unit: string; quantity: number }> };
      page: { totalCount: number; hasMore: boolean; nextCursor: string | null };
    };
    expect(firstPage.period).toEqual({ fromDate: '2026-02-01', toDate: '2026-02-28' });
    expect(firstPage.rows).toMatchObject([{ name: 'Analytics Aluminum', quantity: 2, classification: 'slow_moving' }]);
    expect(firstPage.summary).toEqual({ productCount: 2, fastMovingCount: 1, slowMovingCount: 1, outboundByUnit: [{ unit: 'length', quantity: 2 }, { unit: 'sheet', quantity: 7 }] });
    expect(firstPage.page).toMatchObject({ totalCount: 2, hasMore: true });
    expect(firstPage.page.nextCursor).toEqual(expect.any(String));

    const second = await app.request(`/analytics/movement/items?fromDate=2026-02-01&toDate=2026-02-28&threshold=5&limit=1&cursor=${encodeURIComponent(firstPage.page.nextCursor!)}`, { headers });
    expect(second.status).toBe(200);
    const secondPage = await second.json() as typeof firstPage;
    expect(secondPage.rows).toMatchObject([{ name: 'Analytics Glass', quantity: 7, classification: 'fast_moving' }]);
    expect(secondPage.summary).toEqual(firstPage.summary);
    expect(secondPage.page).toMatchObject({ totalCount: 2, hasMore: false, nextCursor: null });

    const allTime = await app.request('/analytics/movement/items?scope=all&threshold=5&limit=1', { headers });
    expect(allTime.status).toBe(200);
    expect(await allTime.json()).toMatchObject({ period: { fromDate: null, toDate: null }, summary: { productCount: 2 } });
    const legacyMonth = await app.request('/analytics/movement/items?month=2026-02&threshold=5&limit=1', { headers });
    expect(legacyMonth.status).toBe(200);
    expect(await legacyMonth.json()).toMatchObject({ period: { fromDate: '2026-02-01', toDate: '2026-02-28' } });

    expect((await app.request('/analytics/movement/items?month=2026-13', { headers })).status).toBe(400);
    expect((await app.request('/analytics/movement/items?fromDate=2026-02-30', { headers })).status).toBe(400);
    expect((await app.request('/analytics/movement/items?fromDate=2026-03-01&toDate=2026-02-01', { headers })).status).toBe(400);
    expect((await app.request('/analytics/movement/items?scope=all&fromDate=2026-02-01', { headers })).status).toBe(400);
    expect((await app.request('/analytics/movement/items?threshold=-1', { headers })).status).toBe(400);
    expect((await app.request('/analytics/movement/items?limit=101', { headers })).status).toBe(400);
    expect((await app.request('/analytics/movement/items?cursor=invalid!', { headers })).status).toBe(400);
  });

  it('returns authenticated demand forecasts with complete response metadata', async () => {
    const token = await login(app, ADMIN);
    const res = await app.request('/analytics/demand-forecast?historyMonths=3', { headers: { authorization: 'Bearer ' + token } });
    expect(res.status).toBe(200);
    const body = await res.json() as { method: string; historyMonths: number; products: Array<{ history: unknown[]; status: string; currentMonthToDateQuantity: number }> };
    expect(body).toMatchObject({ method: 'simple_exponential_smoothing', alpha: 0.3, horizonMonths: 1, minimumPositiveMonths: 3, historyMonths: 3 });
    expect(body.products.every((product) => product.history.length === 3)).toBe(true);
    expect(body.products.every((product) => Number.isFinite(product.currentMonthToDateQuantity))).toBe(true);

    const paged = await app.request('/analytics/demand-forecast/page?historyMonths=3&limit=1', { headers: { authorization: 'Bearer ' + token } });
    expect(paged.status).toBe(200);
    const pagedBody = await paged.json() as { products: Array<{ forecastQuantity: number | null; currentMonthToDateQuantity: number }>; page: { limit: number; totalCount: number; hasMore: boolean; nextCursor: string | null } };
    expect(pagedBody.page.limit).toBe(1);
    expect(pagedBody.products.every((product) => product.forecastQuantity !== null)).toBe(true);
    expect(pagedBody.products.every((product) => Number.isFinite(product.currentMonthToDateQuantity))).toBe(true);
    expect((await app.request('/analytics/demand-forecast/page?limit=0', { headers: { authorization: 'Bearer ' + token } })).status).toBe(400);
    expect((await app.request('/analytics/demand-forecast/page?cursor=not-a-cursor', { headers: { authorization: 'Bearer ' + token } })).status).toBe(400);
    expect((await app.request('/analytics/demand-forecast?historyMonths=61', { headers: { authorization: 'Bearer ' + token } })).status).toBe(400);
  });

  it('returns an authenticated rolling forecast backtest for a selected product', async () => {
    const token = await login(app, ADMIN);
    const productId = listProducts()[0].id;
    const headers = { authorization: 'Bearer ' + token };
    const res = await app.request(`/analytics/demand-forecast/backtest?productId=${encodeURIComponent(productId)}&months=2&historyMonths=3`, { headers });
    expect(res.status).toBe(200);
    const body = await res.json() as {
      productId: string;
      method: string;
      alpha: number;
      periods: Array<{ month: string; forecastQuantity: number | null; actualQuantity: number; absoluteError: number | null; previousMonthForecastQuantity: number; previousMonthAbsoluteError: number | null }>;
      summary: { evaluatedMonths: number; totalActualQuantity: number; meanAbsoluteError: number | null; weightedAbsolutePercentageError: number | null; previousMonthBaseline: { meanAbsoluteError: number | null; weightedAbsolutePercentageError: number | null } };
    };
    expect(body).toMatchObject({ productId, method: 'simple_exponential_smoothing', alpha: 0.3 });
    expect(body.periods).toHaveLength(2);
    expect(body.periods.every((period) => period.forecastQuantity === null || period.absoluteError === Math.abs(period.forecastQuantity - period.actualQuantity))).toBe(true);
    expect(body.periods.every((period) => period.previousMonthForecastQuantity >= 0)).toBe(true);
    expect(body.periods.every((period) => period.previousMonthAbsoluteError === null || Number.isFinite(period.previousMonthAbsoluteError))).toBe(true);
    expect(body.summary.evaluatedMonths).toBe(body.periods.filter((period) => period.forecastQuantity !== null).length);
    expect(Number.isFinite(body.summary.totalActualQuantity)).toBe(true);
    expect(body.summary.weightedAbsolutePercentageError === null || Number.isFinite(body.summary.weightedAbsolutePercentageError)).toBe(true);
    expect((await app.request('/analytics/demand-forecast/backtest?productId=missing', { headers })).status).toBe(404);
    expect((await app.request(`/analytics/demand-forecast/backtest?productId=${encodeURIComponent(productId)}&months=13`, { headers })).status).toBe(400);
    expect((await app.request('/analytics/demand-forecast/backtest?months=2', { headers })).status).toBe(400);
  });

  it('returns SES forecast for a known series', async () => {
    const token = await login(app, ADMIN);
    const res = await app.request('/analytics/forecast', {
      method: 'POST',
      headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
      body: JSON.stringify({ quantities: [10, 20, 30], alpha: 0.5 }),
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ alpha: 0.5, forecast: 22.5 });
  });
});

