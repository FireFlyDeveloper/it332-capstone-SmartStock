/**
 * Reports tests — authenticated operational report summaries for SmartStock.
 *
 * Author: FireFlyDeveloper
 * Last touched: 2026-07-17
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { Hono } from 'hono';
import { authRoutes } from '../auth/routes.js';
import { createUser, _resetUserStore, type Role } from '../auth/users.js';
import { hashPassword } from '../auth/hash.js';
import { _resetOrderStore, createOrder } from '../orders/store.js';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { _resetInventoryStore, createProduct, recordInboundStock, recordOutboundStock, updateProduct, listInventoryPolicyHistory, hydrateInventoryPolicyHistory, resetInventoryPolicyHistory } from '../inventory/store.js';
import { buildDemandForecastReport, buildPolicyPerformanceReport } from './service.js';
import { reportsRoutes } from './routes.js';
import ExcelJS from 'exceljs';

function buildApp() {
  const app = new Hono();
  app.route('/auth', authRoutes);
  app.route('/reports', reportsRoutes);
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
const ADMIN = 'reports-admin' + AT + 'smartstock.local';
const STAFF = 'reports-staff' + AT + 'smartstock.local';

function seedReportOrders() {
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

  const cancelled = createOrder({
    referenceNumber: 'SS-2026-02002',
    customerName: 'Cancelled Customer',
    customerPhone: '+639****2002',
    deliveryAddress: 'Cavite',
    deliveryDate: '2026-02-21',
    paidAmount: 999,
    items: [{ productId: 'ALU-2', name: 'Aluminum Cancelled', quantity: 1, unitPrice: 999 }],
  });
  cancelled.createdAt = '2026-02-10T10:00:00.000Z';
  cancelled.orderStatus = 'cancelled';
}

async function seedReportInventory() {
  const aluminum = await createProduct({ sku: 'ALU-RP-01', name: 'Report Aluminum', category: 'aluminum', unit: 'length', stock: 1, price: 50, threshold: 5 });
  const glass = await createProduct({ sku: 'GLS-RP-01', name: 'Report Glass', category: 'glass', unit: 'sheet', stock: 0, price: 100, threshold: 5 });

  await recordInboundStock(glass.id, { quantity: 10, unitCost: 100, referenceNo: 'PO-RP-001', supplier: 'Supplier A', occurredAt: '2026-01-10T00:00:00.000Z' });
  await recordInboundStock(glass.id, { quantity: 4, unitCost: 100, referenceNo: 'PO-RP-002', supplier: 'Supplier B', occurredAt: '2026-03-10T00:00:00.000Z' });
  await recordInboundStock(aluminum.id, { quantity: 6, unitCost: 50, referenceNo: 'PO-RP-003', supplier: 'Supplier A', occurredAt: '2026-01-12T00:00:00.000Z' });
  await recordOutboundStock(glass.id, { quantity: 7, referenceNo: 'SO-RP-001', occurredAt: '2026-02-01T00:00:00.000Z' });
  await recordOutboundStock(aluminum.id, { quantity: 2, referenceNo: 'SO-RP-002', occurredAt: '2026-02-03T00:00:00.000Z' });
}

async function authedRequest(app: Hono, path: string, email = ADMIN) {
  const token = await login(app, email);
  return app.request(path, { headers: { authorization: 'Bearer ' + token } });
}

describe('reports routes', () => {
  let app: Hono;

  beforeEach(async () => {
    _resetUserStore();
    _resetOrderStore(false);
    _resetInventoryStore(false);
    seedReportOrders();
    await seedReportInventory();
    app = buildApp();
    await seedUser(ADMIN, 'admin');
    await seedUser(STAFF, 'staff');
  });

  it('blocks anonymous and staff access to report data and exports', async () => {
    expect((await app.request('/reports/sales/monthly')).status).toBe(401);

    const staffPaths = [
      '/reports/orders/summary',
      '/reports/sales/monthly',
      '/reports/purchases/annual?year=2026',
      '/reports/inventory/evaluation',
      '/reports/policy-performance',
      '/reports/policy-performance/page',
      '/reports/spending?year=2026',
      '/reports/export?type=sales&format=pdf',
    ];
    for (const path of staffPaths) {
      const staff = await authedRequest(app, path, STAFF);
      expect(staff.status, `GET ${path}`).toBe(403);
    }
  });

  it('serves backend order summary metrics with date filters', async () => {
    const delivered = createOrder({
      referenceNumber: 'SS-2026-03001',
      customerName: 'Delivered Customer',
      customerPhone: '+639****3001',
      deliveryAddress: 'Laguna',
      deliveryDate: '2026-02-22',
      paidAmount: 150,
      items: [{ productId: 'GLS-1', name: 'Glass', quantity: 1, unitPrice: 150 }],
    });
    delivered.orderStatus = 'delivered';

    const all = await authedRequest(buildApp(), '/reports/orders/summary');
    expect(all.status).toBe(200);
    expect(await all.json()).toEqual({
      totalOrders: 4,
      totalSales: 150,
      completedCount: 1,
      pendingOrders: 2,
      statusCounts: { completed: 1, inProgress: 2, pending: 0, cancelled: 1 },
      paymentCounts: { paid: 3, pending: 0, partial: 1, refunded: 0 },
    });

    const filtered = await authedRequest(buildApp(), '/reports/orders/summary?fromDate=2026-01-20&toDate=2026-01-20');
    expect(filtered.status).toBe(200);
    expect(await filtered.json()).toMatchObject({ totalOrders: 1, pendingOrders: 1, statusCounts: { inProgress: 1 } });
    expect((await authedRequest(buildApp(), '/reports/orders/summary?fromDate=2026-02-30')).status).toBe(400);
    expect((await authedRequest(buildApp(), '/reports/orders/summary?fromDate=2026-03-01&toDate=2026-02-01')).status).toBe(400);
  });

  it('allows admin to access report JSON summaries', async () => {
    const admin = await authedRequest(app, '/reports/spending', ADMIN);
    expect(admin.status).toBe(200);
  });

  it('returns monthly sales report summaries with stable totals', async () => {
    const res = await authedRequest(app, '/reports/sales/monthly');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      report: 'monthly_sales',
      totals: { months: 2, transactionCount: 2, grossSales: 500 },
      rows: [
        { month: '2026-01', transactionCount: 1, grossSales: 200 },
        { month: '2026-02', transactionCount: 1, grossSales: 300 },
      ],
    });
  });

  it('returns annual purchases report summaries with product and supplier detail', async () => {
    const res = await authedRequest(app, '/reports/purchases/annual?year=2026');
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      report: 'annual_purchases',
      year: 2026,
      totals: { groups: 3, transactionCount: 3, totalQuantity: 20, totalCost: 1700, unpricedReceiptCount: 0, unpricedQuantity: 0 },
      rows: [
        { materialType: 'aluminum', supplier: 'Supplier A', productId: expect.any(String), productName: 'Report Aluminum', sku: 'ALU-RP-01', unit: 'length', transactionCount: 1, totalQuantity: 6, totalCost: 300, unpricedReceiptCount: 0, unpricedQuantity: 0 },
        { materialType: 'glass', supplier: 'Supplier A', productId: expect.any(String), productName: 'Report Glass', sku: 'GLS-RP-01', unit: 'sheet', transactionCount: 1, totalQuantity: 10, totalCost: 1000, unpricedReceiptCount: 0, unpricedQuantity: 0 },
        { materialType: 'glass', supplier: 'Supplier B', productId: expect.any(String), productName: 'Report Glass', sku: 'GLS-RP-01', unit: 'sheet', transactionCount: 1, totalQuantity: 4, totalCost: 400, unpricedReceiptCount: 0, unpricedQuantity: 0 },
      ],
    });
  });

  it('validates annual purchases report year query', async () => {
    const res = await authedRequest(app, '/reports/purchases/annual?year=bad');
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'year must be an integer between 1900 and 3000' });
  });

  it('returns inventory evaluation report summaries sorted by product name', async () => {
    const res = await authedRequest(app, '/reports/inventory/evaluation');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      report: 'inventory_evaluation',
      totals: { products: 2, totalStock: 12, totalInventoryValue: 950, lowStockCount: 1 },
      rows: [
        { sku: 'ALU-RP-01', name: 'Report Aluminum', category: 'aluminum', stock: 5, unit: 'length', unitPrice: 50, inventoryValue: 250, threshold: 5, stockStatus: 'low_stock' },
        { sku: 'GLS-RP-01', name: 'Report Glass', category: 'glass', stock: 7, unit: 'sheet', unitPrice: 100, inventoryValue: 700, threshold: 5, stockStatus: 'healthy' },
      ],
    });
  });

  it('returns spending report summaries by material type and supplier', async () => {
    const res = await authedRequest(app, '/reports/spending?year=2026');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      report: 'spending',
      year: 2026,
      formula: 'For each inbound stock receipt in the selected UTC calendar year, multiply received quantity by the product’s current listed selling price; sum those line estimates.',
      disclaimer: 'Monetary values are estimates based on reference selling prices and do not represent actual procurement expenditures or supplier acquisition costs. The current listed price is applied to past receipts. Receipts without a current reference selling price are excluded from the estimate and reported separately.',
      totals: { groups: 3, estimatedAnnualValueAtReferencePrices: 1700, referencePricedReceiptCount: 3, referenceUnpricedReceiptCount: 0, referenceUnpricedQuantity: 0 },
      rows: [
        { materialType: 'aluminum', supplier: 'Supplier A', unit: 'length', receivedQuantity: 6, estimatedValueAtReferencePrices: 300, referencePricedReceiptCount: 1, referenceUnpricedReceiptCount: 0, referencePricedQuantity: 6, referenceUnpricedQuantity: 0, percentageOfEstimatedValue: 17.65 },
        { materialType: 'glass', supplier: 'Supplier A', unit: 'sheet', receivedQuantity: 10, estimatedValueAtReferencePrices: 1000, referencePricedReceiptCount: 1, referenceUnpricedReceiptCount: 0, referencePricedQuantity: 10, referenceUnpricedQuantity: 0, percentageOfEstimatedValue: 58.82 },
        { materialType: 'glass', supplier: 'Supplier B', unit: 'sheet', receivedQuantity: 4, estimatedValueAtReferencePrices: 400, referencePricedReceiptCount: 1, referenceUnpricedReceiptCount: 0, referencePricedQuantity: 4, referenceUnpricedQuantity: 0, percentageOfEstimatedValue: 23.53 },
      ],
    });
  });

  it('keeps reference-price estimates grouped by material, supplier, and unit and verifies the manual calculation', async () => {
    const secondGlass = await createProduct({ sku: 'GLS-RP-02', name: 'Second Report Glass', category: 'glass', unit: 'piece', stock: 0, price: 80, threshold: 5 });
    await recordInboundStock(secondGlass.id, { quantity: 2, unitCost: 50, referenceNo: 'PO-RP-004', supplier: 'Supplier A', occurredAt: '2026-02-10T00:00:00.000Z' });

    const res = await authedRequest(app, '/reports/spending?year=2026');
    expect(res.status).toBe(200);
    const estimate = await res.json() as { totals: { groups: number; estimatedAnnualValueAtReferencePrices: number }; rows: Array<Record<string, unknown>> };
    // Manual: (6×50) + (10×100) + (4×100) + (2×80) = 1,860; receipt unitCost totals 1,800.
    expect(estimate.totals.estimatedAnnualValueAtReferencePrices).toBe(6 * 50 + 10 * 100 + 4 * 100 + 2 * 80);
    expect(estimate.totals.estimatedAnnualValueAtReferencePrices).not.toBe(1800);
    expect(estimate.totals.groups).toBe(4);
    expect(estimate.rows).toEqual([
      expect.objectContaining({ materialType: 'aluminum', supplier: 'Supplier A', unit: 'length', receivedQuantity: 6, estimatedValueAtReferencePrices: 300, percentageOfEstimatedValue: 16.13 }),
      expect.objectContaining({ materialType: 'glass', supplier: 'Supplier A', unit: 'piece', receivedQuantity: 2, estimatedValueAtReferencePrices: 160, percentageOfEstimatedValue: 8.6 }),
      expect.objectContaining({ materialType: 'glass', supplier: 'Supplier A', unit: 'sheet', receivedQuantity: 10, estimatedValueAtReferencePrices: 1000, percentageOfEstimatedValue: 53.76 }),
      expect.objectContaining({ materialType: 'glass', supplier: 'Supplier B', unit: 'sheet', receivedQuantity: 4, estimatedValueAtReferencePrices: 400, percentageOfEstimatedValue: 21.51 }),
    ]);

    const recorded = await authedRequest(app, '/reports/purchases/annual?year=2026');
    expect((await recorded.json() as { totals: { totalCost: number } }).totals.totalCost).toBe(1800);
  });

  it('builds the forecast export from the report service and exposes its evidence coverage', async () => {
    const product = await createProduct({ sku: 'FC-RP-01', name: 'Forecast Report Glass', category: 'glass', unit: 'sheet', stock: 2, price: 40, threshold: 5 });
    for (const [index, createdAt] of ['2026-01-15T12:00:00.000Z', '2026-02-15T12:00:00.000Z', '2026-03-15T12:00:00.000Z'].entries()) {
      const order = createOrder({
        referenceNumber: `FC-RP-${index + 1}`,
        customerName: 'Forecast Customer',
        customerPhone: '+639****0000',
        deliveryAddress: 'Balayan',
        deliveryDate: createdAt.slice(0, 10),
        paidAmount: 100,
        items: [{ productId: product.id, name: product.name, quantity: index + 1, unitPrice: 40 }],
      });
      order.createdAt = createdAt;
      order.orderStatus = 'delivered';
    }

    const report = await buildDemandForecastReport(new Date('2026-11-02T00:00:00.000Z'));
    expect(report.totals).toMatchObject({ productCount: 3, availableForecasts: 1, insufficientHistory: 2 });
    expect(report.rows).toHaveLength(1);
    expect(report.rows[0]).toMatchObject({ name: 'Forecast Report Glass', status: 'available', positiveMonths: 3 });
    expect(JSON.parse(report.rows[0].history)).toEqual(expect.arrayContaining([
      { month: '2026-01', quantity: 1 },
      { month: '2026-02', quantity: 2 },
      { month: '2026-03', quantity: 3 },
    ]));
  });

  it('uses the selected year in purchase and spending PDF/XLSX exports', async () => {
    const historical = await createProduct({ sku: 'HIST-RP-01', name: 'Historical Receipt', category: 'glass', unit: 'piece', stock: 0, price: 10, threshold: 1 });
    await recordInboundStock(historical.id, { quantity: 2, unitCost: 25, referenceNo: 'PO-2025-RP', supplier: 'Supplier Past', occurredAt: '2025-05-20T00:00:00.000Z' });

    for (const type of ['purchases', 'spending'] as const) {
      const response = await authedRequest(app, `/reports/export?type=${type}&year=2025&format=xlsx`, ADMIN);
      expect(response.status).toBe(200);
      const workbook = new ExcelJS.Workbook();
      const workbookData = Buffer.from(await response.arrayBuffer()) as unknown as Parameters<ExcelJS.Workbook['xlsx']['load']>[0];
      await workbook.xlsx.load(workbookData);
      const worksheet = workbook.worksheets[0];
      const yearRow = worksheet.getRows(1, worksheet.rowCount)?.find((row) => row.getCell(1).value === 'Year');
      expect(yearRow?.getCell(2).value).toBe(2025);
      const totalLabel = type === 'spending' ? 'estimatedAnnualValueAtReferencePrices' : 'totalCost';
      const totalRow = worksheet.getRows(1, worksheet.rowCount)?.find((row) => row.getCell(1).value === totalLabel);
      expect(totalRow?.getCell(2).value).toBe(type === 'spending' ? 20 : 50);
      if (type === 'spending') {
        const formulaRow = worksheet.getRows(1, worksheet.rowCount)?.find((row) => row.getCell(1).value === 'Formula');
        const disclaimerRow = worksheet.getRows(1, worksheet.rowCount)?.find((row) => row.getCell(1).value === 'Disclaimer');
        expect(formulaRow?.getCell(2).value).toContain('received quantity');
        expect(disclaimerRow?.getCell(2).value).toContain('do not represent actual procurement expenditures');
      }
    }

    const invalidYear = await authedRequest(app, '/reports/export?type=spending&year=bad&format=pdf', ADMIN);
    expect(invalidYear.status).toBe(400);
    expect(await invalidYear.json()).toEqual({ error: 'year must be an integer between 1900 and 3000' });
  });

  it('exports a forecast/current-policy report as PDF and XLSX for admins', async () => {
    const pdf = await authedRequest(app, '/reports/export?type=forecast&format=pdf', ADMIN);
    expect(pdf.status).toBe(200);
    expect(pdf.headers.get('content-disposition')).toBe('attachment; filename="smartstock-forecast-report.pdf"');
    const pdfBytes = Buffer.from(await pdf.arrayBuffer());
    expect(pdfBytes.subarray(0, 4).toString()).toBe('%PDF');

    const xlsx = await authedRequest(app, '/reports/export?type=forecast&format=xlsx', ADMIN);
    expect(xlsx.status).toBe(200);
    expect(xlsx.headers.get('content-disposition')).toBe('attachment; filename="smartstock-forecast-report.xlsx"');
    expect(Buffer.from(await xlsx.arrayBuffer()).subarray(0, 2).toString()).toBe('PK');
  });

  it('exports PDF reports for admin with download headers and a PDF signature', async () => {
    const res = await authedRequest(app, '/reports/export?type=sales&format=pdf', ADMIN);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('application/pdf');
    expect(res.headers.get('content-disposition')).toBe('attachment; filename="smartstock-sales-report.pdf"');

    const bytes = new Uint8Array(await res.arrayBuffer());
    expect(bytes.length).toBeGreaterThan(100);
    expect(Buffer.from(bytes.subarray(0, 4)).toString('utf8')).toBe('%PDF');
  });

  it('exports XLSX reports for admin with download headers and a non-empty workbook', async () => {
    const res = await authedRequest(app, '/reports/export?type=inventory&format=xlsx', ADMIN);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    expect(res.headers.get('content-disposition')).toBe('attachment; filename="smartstock-inventory-report.xlsx"');

    const bytes = new Uint8Array(await res.arrayBuffer());
    expect(bytes.length).toBeGreaterThan(100);
    expect(Buffer.from(bytes.subarray(0, 2)).toString('utf8')).toBe('PK');
  });

  it('exports a CSV report with metadata, totals, and safely quoted detail rows', async () => {
    await createProduct({ sku: 'CSV-RP-01', name: '=2+3', category: 'glass', unit: 'sheet', stock: 2, price: 50, threshold: 1 });
    const response = await authedRequest(app, '/reports/export?type=inventory&format=csv', ADMIN);
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('text/csv');
    expect(response.headers.get('content-disposition')).toBe('attachment; filename="smartstock-inventory-report.csv"');
    const csv = await response.text();
    expect(csv).toContain('Inventory Evaluation');
    expect(csv).toContain('Summary metric');
    expect(csv).toContain('"name"');
    expect(csv).toContain("'=2+3");
  });

  it('supports CSV for every Reports export type', async () => {
    for (const type of ['sales', 'purchases', 'inventory', 'spending', 'forecast', 'policy-performance']) {
      const response = await authedRequest(app, `/reports/export?type=${type}&format=csv`, ADMIN);
      expect(response.status, `${type} CSV`).toBe(200);
      expect(response.headers.get('content-type')).toContain('text/csv');
      expect(response.headers.get('content-disposition')).toContain(`smartstock-${type}-report.csv`);
    }
  });

  it('records baseline and observed stock/reorder-point transitions in memory mode', async () => {
    const product = await createProduct({ sku: 'POLICY-EVENT', name: 'Policy Event', category: 'glass', unit: 'sheet', stock: 4, price: 10, threshold: 2 });
    const baseline = listInventoryPolicyHistory().find((event) => event.productId === product.id);
    expect(baseline?.eventType).toBe('baseline');
    await recordInboundStock(product.id, { quantity: 1, referenceNo: 'POLICY-IN' });
    await recordOutboundStock(product.id, { quantity: 5, referenceNo: 'POLICY-OUT' });
    await updateProduct(product.id, { threshold: 3 });
    await updateProduct(product.id, { stock: 1, threshold: 2 });
    const changed = listInventoryPolicyHistory().filter((event) => event.productId === product.id);
    expect(changed.map((event) => event.eventType)).toEqual([
      'baseline', 'stock_changed', 'stock_changed', 'threshold_changed', 'stock_and_threshold_changed',
    ]);
  });

  it('reports time-weighted stock, threshold changes and stockout intervals from snapshots', async () => {
    const product = await createProduct({ sku: 'POLICY-REPORT', name: 'Policy Report', category: 'glass', unit: 'sheet', stock: 4, price: 10, threshold: 2 });
    const start = Date.parse('2026-01-01T00:00:00.000Z');
    hydrateInventoryPolicyHistory([
      { id: 1, productId: product.id, recordedAt: new Date(start).toISOString(), eventType: 'baseline', stockBefore: null, stockAfter: 2, thresholdBefore: null, thresholdAfter: 2 },
      { id: 2, productId: product.id, recordedAt: new Date(start + 86400000).toISOString(), eventType: 'stock_and_threshold_changed', stockBefore: 2, stockAfter: 0, thresholdBefore: 2, thresholdAfter: 3 },
      { id: 3, productId: product.id, recordedAt: new Date(start + 2 * 86400000).toISOString(), eventType: 'stock_and_threshold_changed', stockBefore: 0, stockAfter: 4, thresholdBefore: 3, thresholdAfter: 1 },
    ]);
    const report = await buildPolicyPerformanceReport(new Date(start + 3 * 86400000));
    const row = report.rows.find((item) => item.productId === product.id)!;
    expect(row.trackingDays).toBe(3);
    expect(row.timeWeightedAverageOnHand).toBe(2);
    expect(row.daysAtOrBelowReorderPoint).toBe(2);
    expect(row.percentTimeAtOrBelowReorderPoint).toBe(66.6667);
    expect(row.outOfStockDays).toBe(1);
    expect(row.policyPeriods.map(period => ({ startedAt: period.startedAt, endedAt: period.endedAt, reorderPoint: period.reorderPoint, trackingDays: period.trackingDays }))).toEqual([
      { startedAt: new Date(start).toISOString(), endedAt: new Date(start + 86400000).toISOString(), reorderPoint: 2, trackingDays: 1 },
      { startedAt: new Date(start + 86400000).toISOString(), endedAt: new Date(start + 2 * 86400000).toISOString(), reorderPoint: 3, trackingDays: 1 },
      { startedAt: new Date(start + 2 * 86400000).toISOString(), endedAt: null, reorderPoint: 1, trackingDays: 1 },
    ]);
    expect(row.reorderPointChanges).toBe(2);
    expect(report.assumption).toContain('does not infer causal effects');
  });

  it('keeps the migration additive, idempotent and forward-only', () => {
    const sql = readFileSync(resolve(process.cwd(), '../db/migrations/20261029_inventory_policy_history.sql'), 'utf8');
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS inventory_policy_history');
    expect(sql).toContain('CREATE OR REPLACE FUNCTION record_inventory_policy_history()');
    expect(sql).toContain('DROP TRIGGER IF EXISTS products_inventory_policy_history');
    expect(sql).toContain('AFTER INSERT OR UPDATE OF stock, threshold ON products');
    expect(sql).toContain('WHERE NOT EXISTS');
    expect(sql).toContain('IS DISTINCT FROM');
    expect(sql).toContain('no pre-activation history');
  });

  it('returns no fabricated duration for empty history and requires authentication', async () => {
    resetInventoryPolicyHistory();
    const product = await createProduct({ sku: 'POLICY-EMPTY', name: 'Policy Empty', category: 'glass', unit: 'sheet', stock: 0, price: 10, threshold: 3 });
    resetInventoryPolicyHistory();
    const anon = await app.request('/reports/policy-performance');
    expect(anon.status).toBe(401);
    const response = await authedRequest(app, '/reports/policy-performance');
    expect(response.status).toBe(200);
    const report = await response.json() as { trackingStart: string | null; rows: Array<Record<string, unknown>> };
    const row = report.rows.find((item) => item.productId === product.id)!;
    expect(report.trackingStart).toBeNull();
    expect(report).toMatchObject({
      method: expect.any(String),
      assumption: expect.stringContaining('No pre-activation history'),
      totals: {
        products: expect.any(Number),
        productsWithHistory: expect.any(Number),
        trackingDays: 0,
        outOfStockProductCount: expect.any(Number),
        reorderPointChanges: expect.any(Number),
      },
    });
    expect(row).toMatchObject({
      policyPeriods: [],
      unit: 'sheet',
      currentStock: 0,
      currentReorderPoint: 3,
      trackingStartedAt: null,
      trackingDays: 0,
      timeWeightedAverageOnHand: null,
      daysAtOrBelowReorderPoint: 0,
      percentTimeAtOrBelowReorderPoint: null,
      outOfStockDays: 0,
      status: 'at_or_below_reorder_point',
    });
  });

  it('paginates observed policy performance with a stable name/id cursor', async () => {
    const first = await authedRequest(app, '/reports/policy-performance/page?limit=1');
    expect(first.status).toBe(200);
    const firstPage = await first.json() as { rows: Array<{ productId: string; name: string }>; page: { limit: number; totalCount: number; hasMore: boolean; nextCursor: string | null } };
    expect(firstPage.page).toMatchObject({ limit: 1, totalCount: 2, hasMore: true });
    expect(firstPage.page.nextCursor).toEqual(expect.any(String));

    const second = await authedRequest(app, `/reports/policy-performance/page?limit=1&cursor=${encodeURIComponent(firstPage.page.nextCursor!)}`);
    expect(second.status).toBe(200);
    const secondPage = await second.json() as typeof firstPage;
    expect(secondPage.page).toMatchObject({ limit: 1, totalCount: 2, hasMore: false, nextCursor: null });
    expect(secondPage.rows[0].name).toBe('Report Glass');
    expect(secondPage.rows[0].name).not.toBe(firstPage.rows[0].name);
    expect(secondPage.rows[0].productId).not.toBe(firstPage.rows[0].productId);
  });

  it('validates observed policy-performance page parameters', async () => {
    expect((await authedRequest(app, '/reports/policy-performance/page?limit=101')).status).toBe(400);
    expect((await authedRequest(app, '/reports/policy-performance/page?cursor=bad!')).status).toBe(400);
  });

  it('exports observed policy performance as PDF/XLSX only for admins', async () => {
    const staff = await authedRequest(app, '/reports/export?type=policy-performance&format=pdf', STAFF);
    expect(staff.status).toBe(403);
    const pdf = await authedRequest(app, '/reports/export?type=policy-performance&format=pdf', ADMIN);
    expect(pdf.status).toBe(200);
    expect(Buffer.from(await pdf.arrayBuffer()).subarray(0, 4).toString()).toBe('%PDF');
    const xlsx = await authedRequest(app, '/reports/export?type=policy-performance&format=xlsx', ADMIN);
    expect(xlsx.status).toBe(200);
    expect(Buffer.from(await xlsx.arrayBuffer()).subarray(0, 2).toString()).toBe('PK');
  });
});
