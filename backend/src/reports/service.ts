/**
 * Reports service — stable JSON report DTOs composed from analytics and stores.
 *
 * Author: FireFlyDeveloper
 * Last touched: 2026-07-17
 */

import { listOrders } from '../orders/store.js';
import { isDbSyncActive } from '../db/syncState.js';
import { getOrderSummaryReportDb, listPolicyPerformancePageDb } from '../db/postgresStore.js';
import { getAnnualPurchases, getAnnualPurchasesPage, getSalesTrends, getDemandForecastPage, PROCUREMENT_REFERENCE_ESTIMATE_FORMULA, PROCUREMENT_REFERENCE_ESTIMATE_DISCLAIMER } from '../analytics/service.js';
import { listProducts, readInventoryPolicyHistory, type InventoryPolicyEvent, type Product } from '../inventory/store.js';

function currentUtcYear() {
  return new Date().getUTCFullYear();
}

function roundTwo(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export async function buildOrderSummaryReport(fromDate?: string, toDate?: string) {
  if (isDbSyncActive()) {
    const summary = await getOrderSummaryReportDb(fromDate, toDate);
    if (!summary) throw new Error('PostgreSQL is unavailable for reports order summary');
    return summary;
  }
  const orders = listOrders().filter((order) => (
    (!fromDate || order.deliveryDate >= fromDate) && (!toDate || order.deliveryDate <= toDate)
  ));
  const count = (predicate: (order: (typeof orders)[number]) => boolean) => orders.filter(predicate).length;
  const processingCount = count((order) => order.orderStatus === 'processing');
  const inTransitCount = count((order) => order.orderStatus === 'in_transit');
  const completedCount = count((order) => order.orderStatus === 'delivered');
  const cancelledCount = count((order) => order.orderStatus === 'cancelled');
  const pendingPaymentCount = count((order) => order.paymentStatus === 'unpaid');
  const partialPaymentCount = count((order) => order.paymentStatus === 'partial');
  const paidCount = count((order) => order.paymentStatus === 'paid');
  const refundedCount = count((order) => order.paymentStatus === 'refunded');

  return {
    totalOrders: orders.length,
    totalSales: roundTwo(orders.reduce((sum, order) => sum + (order.orderStatus === 'delivered' ? order.total : 0), 0)),
    completedCount,
    pendingOrders: processingCount + inTransitCount,
    statusCounts: {
      completed: completedCount,
      inProgress: processingCount + inTransitCount,
      pending: 0,
      cancelled: cancelledCount,
    },
    paymentCounts: {
      paid: paidCount,
      pending: pendingPaymentCount,
      partial: partialPaymentCount,
      refunded: refundedCount,
    },
  };
}

export async function buildMonthlySalesReport() {
  const monthlyTrend = await getSalesTrends();
  const rows = monthlyTrend
    .filter((row) => row.nonCancelledTransactionCount > 0)
    .map(({ month, nonCancelledTransactionCount, grossOrderValue }) => ({
      month,
      transactionCount: nonCancelledTransactionCount,
      grossSales: grossOrderValue,
    }));
  return {
    report: 'monthly_sales' as const,
    totals: {
      months: rows.length,
      transactionCount: rows.reduce((sum, row) => sum + row.transactionCount, 0),
      grossSales: roundTwo(rows.reduce((sum, row) => sum + row.grossSales, 0)),
    },
    rows,
  };
}

async function listAnnualPurchaseGroups(year: number) {
  const groups: Awaited<ReturnType<typeof getAnnualPurchasesPage>>['groups'] = [];
  let cursor: { materialType: string; supplier: string; productId: string } | null = null;
  let pages = 0;
  do {
    const page = await getAnnualPurchasesPage(year, 100, cursor);
    groups.push(...page.groups);
    if (!page.page.hasMore) break;
    if (!page.page.nextCursor) throw new Error('Annual purchases page is missing its next cursor');
    cursor = page.page.nextCursor;
    pages += 1;
    if (pages > 10000) throw new Error('Annual purchases exceeded the report page safety limit');
  } while (cursor);
  return groups;
}

export async function buildAnnualPurchasesReport(year = currentUtcYear()) {
  const rows = await listAnnualPurchaseGroups(year);
  return {
    report: 'annual_purchases' as const,
    year,
    totals: {
      groups: rows.length,
      transactionCount: rows.reduce((sum, row) => sum + row.transactionCount, 0),
      totalQuantity: rows.reduce((sum, row) => sum + row.totalQuantity, 0),
      totalCost: roundTwo(rows.reduce((sum, row) => sum + row.totalCost, 0)),
      unpricedReceiptCount: rows.reduce((sum, row) => sum + row.unpricedReceiptCount, 0),
      unpricedQuantity: rows.reduce((sum, row) => sum + row.unpricedQuantity, 0),
    },
    rows,
  };
}

function stockStatus(product: Product): 'low_stock' | 'healthy' {
  return product.stock <= product.threshold ? 'low_stock' : 'healthy';
}

export function buildInventoryEvaluationReport() {
  const rows = listProducts().map((product) => ({
    sku: product.sku,
    name: product.name,
    category: product.category,
    stock: product.stock,
    unit: product.unit,
    unitPrice: product.price,
    inventoryValue: roundTwo(product.stock * product.price),
    threshold: product.threshold,
    stockStatus: stockStatus(product),
  }));

  return {
    report: 'inventory_evaluation' as const,
    totals: {
      products: rows.length,
      totalStock: rows.reduce((sum, row) => sum + row.stock, 0),
      totalInventoryValue: roundTwo(rows.reduce((sum, row) => sum + row.inventoryValue, 0)),
      lowStockCount: rows.filter((row) => row.stockStatus === 'low_stock').length,
    },
    rows,
  };
}

export async function buildSpendingReport(year = currentUtcYear()) {
  const purchaseRows = await listAnnualPurchaseGroups(year);
  const estimatedAnnualValueAtReferencePrices = roundTwo(purchaseRows.reduce((sum, row) => sum + (row.estimatedReferenceValue ?? 0), 0));
  const byMaterialSupplierAndUnit = new Map<string, {
    materialType: string; supplier: string; unit: string; receivedQuantity: number;
    estimatedValueAtReferencePrices: number; referencePricedReceiptCount: number; referenceUnpricedReceiptCount: number;
    referencePricedQuantity: number; referenceUnpricedQuantity: number;
  }>();
  for (const purchase of purchaseRows) {
    const key = JSON.stringify([purchase.materialType, purchase.supplier, purchase.unit]);
    const row = byMaterialSupplierAndUnit.get(key) ?? {
      materialType: purchase.materialType,
      supplier: purchase.supplier,
      unit: purchase.unit,
      receivedQuantity: 0,
      estimatedValueAtReferencePrices: 0,
      referencePricedReceiptCount: 0,
      referenceUnpricedReceiptCount: 0,
      referencePricedQuantity: 0,
      referenceUnpricedQuantity: 0,
    };
    row.receivedQuantity += purchase.totalQuantity;
    if (purchase.referenceSellingPrice === null) {
      row.referenceUnpricedReceiptCount += purchase.transactionCount;
      row.referenceUnpricedQuantity += purchase.totalQuantity;
    } else {
      row.estimatedValueAtReferencePrices += purchase.estimatedReferenceValue ?? 0;
      row.referencePricedReceiptCount += purchase.transactionCount;
      row.referencePricedQuantity += purchase.totalQuantity;
    }
    byMaterialSupplierAndUnit.set(key, row);
  }
  const compare = (left: string, right: string) => left < right ? -1 : left > right ? 1 : 0;
  const rows = [...byMaterialSupplierAndUnit.values()]
    .sort((a, b) => compare(a.materialType, b.materialType) || compare(a.supplier, b.supplier) || compare(a.unit, b.unit))
    .map((row) => ({
      ...row,
      estimatedValueAtReferencePrices: roundTwo(row.estimatedValueAtReferencePrices),
      percentageOfEstimatedValue: estimatedAnnualValueAtReferencePrices === 0 ? 0 : roundTwo((row.estimatedValueAtReferencePrices / estimatedAnnualValueAtReferencePrices) * 100),
    }));

  return {
    report: 'spending' as const,
    year,
    formula: PROCUREMENT_REFERENCE_ESTIMATE_FORMULA,
    disclaimer: PROCUREMENT_REFERENCE_ESTIMATE_DISCLAIMER,
    totals: {
      groups: rows.length,
      estimatedAnnualValueAtReferencePrices,
      referencePricedReceiptCount: purchaseRows.reduce((sum, row) => sum + (row.referenceSellingPrice === null ? 0 : row.transactionCount), 0),
      referenceUnpricedReceiptCount: purchaseRows.reduce((sum, row) => sum + (row.referenceSellingPrice === null ? row.transactionCount : 0), 0),
      referenceUnpricedQuantity: purchaseRows.reduce((sum, row) => sum + (row.referenceSellingPrice === null ? row.totalQuantity : 0), 0),
    },
    rows,
  };
}

export async function buildDemandForecastReport(now = new Date()) {
  const historyMonths = 12;
  const limit = 100;
  const firstPage = await getDemandForecastPage(historyMonths, limit, null, now);
  const products = [...firstPage.products];
  let hasMore = firstPage.page.hasMore;
  let cursor = firstPage.page.nextCursor;
  let pages = 1;
  while (hasMore) {
    if (!cursor) throw new Error('Demand-forecast page is missing its next cursor');
    const page = await getDemandForecastPage(historyMonths, limit, cursor, now);
    products.push(...page.products);
    hasMore = page.page.hasMore;
    cursor = page.page.nextCursor;
    pages += 1;
    if (pages > 10000) throw new Error('Demand forecast exceeded the report page safety limit');
  }
  if (products.length !== firstPage.summary.availableForecasts) {
    throw new Error(`Demand-forecast report returned ${products.length} rows for ${firstPage.summary.availableForecasts} available forecasts`);
  }
  return {
    report: 'forecast' as const,
    method: firstPage.method,
    alpha: firstPage.alpha,
    horizonMonths: firstPage.horizonMonths,
    minimumPositiveMonths: firstPage.minimumPositiveMonths,
    generatedAt: firstPage.generatedAt,
    historyMonths: firstPage.historyMonths,
    assumption: firstPage.assumption,
    totals: firstPage.summary,
    rows: products.map((product) => ({ ...product, history: JSON.stringify(product.history) })),
  };
}

const DAY_MS = 24 * 60 * 60 * 1000;

function roundFour(value: number): number {
  return Math.round((value + Number.EPSILON) * 10_000) / 10_000;
}

const POLICY_PERFORMANCE_METHOD = 'Observed stock and reorder-point snapshots; intervals are time-weighted from each product baseline/event until the next event or report generation time.';
const POLICY_PERFORMANCE_ASSUMPTION = 'History starts at baseline/migration activation. No pre-activation history is backfilled. This report does not infer causal effects, missed demand, lead-time effects, or holding-cost effects.';

function policyDateBoundary(value: string | undefined, endExclusive = false): number | undefined {
  if (!value) return undefined;
  const date = new Date(`${value}T00:00:00.000Z`);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw new Error('policy performance dates must be valid YYYY-MM-DD values');
  }
  if (endExclusive) date.setUTCDate(date.getUTCDate() + 1);
  return date.getTime();
}

export async function buildPolicyPerformanceReport(now = new Date(), fromDate?: string, toDate?: string) {
  const events = await readInventoryPolicyHistory();
  const products = listProducts();
  const byProduct = new Map<string, InventoryPolicyEvent[]>();
  for (const event of events) byProduct.set(event.productId, [...(byProduct.get(event.productId) ?? []), event]);
  const currentTime = now.getTime();
  const rangeStart = policyDateBoundary(fromDate) ?? Number.NEGATIVE_INFINITY;
  const rangeEnd = Math.min(currentTime, policyDateBoundary(toDate, true) ?? currentTime);
  const rows = products.map((product) => {
    const history = (byProduct.get(product.id) ?? []).slice().sort((a, b) =>
      Date.parse(a.recordedAt) - Date.parse(b.recordedAt) || Number(a.id) - Number(b.id));
    const intervals = history.flatMap((event, index) => {
      const eventTime = Date.parse(event.recordedAt);
      const nextTime = index + 1 < history.length ? Date.parse(history[index + 1].recordedAt) : currentTime;
      const start = Math.max(eventTime, rangeStart);
      const end = Math.min(nextTime, rangeEnd, currentTime);
      return end > start ? [{ event, start, end, duration: end - start }] : [];
    });
    const policyPeriods: Array<{
      startedAt: string; endedAt: string | null; reorderPoint: number; trackingDays: number;
      timeWeightedAverageOnHand: number | null; daysAtOrBelowReorderPoint: number;
      percentTimeAtOrBelowReorderPoint: number | null; outOfStockDays: number;
    }> = [];
    let period: { reorderPoint: number; startedAt: number; endedAt: number; tracked: number; weighted: number; below: number; out: number } | null = null;
    const finishPeriod = () => {
      if (!period || period.tracked <= 0) return;
      policyPeriods.push({
        startedAt: new Date(period.startedAt).toISOString(),
        endedAt: period.endedAt < currentTime ? new Date(period.endedAt).toISOString() : null,
        reorderPoint: period.reorderPoint,
        trackingDays: roundFour(period.tracked / DAY_MS),
        timeWeightedAverageOnHand: roundFour(period.weighted / period.tracked),
        daysAtOrBelowReorderPoint: roundFour(period.below / DAY_MS),
        percentTimeAtOrBelowReorderPoint: roundFour(period.below / period.tracked * 100),
        outOfStockDays: roundFour(period.out / DAY_MS),
      });
    };
    for (const interval of intervals) {
      if (!period || period.reorderPoint !== interval.event.thresholdAfter) {
        finishPeriod();
        period = { reorderPoint: interval.event.thresholdAfter, startedAt: interval.start, endedAt: interval.end, tracked: 0, weighted: 0, below: 0, out: 0 };
      }
      period.endedAt = interval.end;
      period.tracked += interval.duration;
      period.weighted += interval.event.stockAfter * interval.duration;
      if (interval.event.stockAfter <= interval.event.thresholdAfter) period.below += interval.duration;
      if (interval.event.stockAfter <= 0) period.out += interval.duration;
    }
    finishPeriod();

    let weightedStock = 0;
    let trackedMs = 0;
    let atOrBelowMs = 0;
    let outOfStockMs = 0;
    let thresholdChanges = 0;
    for (const interval of intervals) {
      weightedStock += interval.event.stockAfter * interval.duration;
      trackedMs += interval.duration;
      if (interval.event.stockAfter <= interval.event.thresholdAfter) atOrBelowMs += interval.duration;
      if (interval.event.stockAfter <= 0) outOfStockMs += interval.duration;
    }
    for (const event of history) {
      const eventTime = Date.parse(event.recordedAt);
      if (event.thresholdBefore !== null && event.thresholdBefore !== event.thresholdAfter
        && eventTime >= rangeStart && eventTime < rangeEnd && eventTime <= currentTime) thresholdChanges += 1;
    }
    const trackingDays = trackedMs / DAY_MS;
    return {
      productId: product.id,
      sku: product.sku,
      name: product.name,
      unit: product.unit,
      trackingStartedAt: intervals.length ? new Date(intervals[0].start).toISOString() : null,
      policyPeriods,
      trackingDays: roundFour(trackingDays),
      timeWeightedAverageOnHand: trackedMs > 0 ? roundFour(weightedStock / trackedMs) : null,
      daysAtOrBelowReorderPoint: roundFour(atOrBelowMs / DAY_MS),
      percentTimeAtOrBelowReorderPoint: trackedMs > 0 ? roundFour(atOrBelowMs / trackedMs * 100) : null,
      outOfStockDays: roundFour(outOfStockMs / DAY_MS),
      reorderPointChanges: thresholdChanges,
      currentStock: product.stock,
      currentReorderPoint: product.threshold,
      status: product.stock <= product.threshold ? 'at_or_below_reorder_point' as const : 'above_reorder_point' as const,
    };
  });
  const populated = rows.filter((row) => row.trackingStartedAt !== null);
  const trackingStart = populated.map((row) => row.trackingStartedAt!).sort()[0] ?? null;
  return {
    report: 'policy_performance' as const,
    trackingStart,
    generatedAt: now.toISOString(),
    method: POLICY_PERFORMANCE_METHOD,
    assumption: POLICY_PERFORMANCE_ASSUMPTION,
    totals: {
      products: rows.length,
      productsWithHistory: populated.length,
      trackingDays: trackingStart ? roundFour(Math.max(0, (rangeEnd - Date.parse(trackingStart)) / DAY_MS)) : 0,
      outOfStockProductCount: rows.filter((row) => row.currentStock <= 0).length,
      reorderPointChanges: rows.reduce((sum, row) => sum + row.reorderPointChanges, 0),
    },
    rows,
  };
}

export interface PolicyPerformanceCursor {
  name: string;
  productId: string;
}

function compareUnicodeCodePoints(left: string, right: string): number {
  const leftPoints = Array.from(left, (character) => character.codePointAt(0)!);
  const rightPoints = Array.from(right, (character) => character.codePointAt(0)!);
  const sharedLength = Math.min(leftPoints.length, rightPoints.length);
  for (let index = 0; index < sharedLength; index += 1) {
    if (leftPoints[index] !== rightPoints[index]) return leftPoints[index] - rightPoints[index];
  }
  return leftPoints.length - rightPoints.length;
}

export function paginatePolicyPerformanceReport(
  report: Awaited<ReturnType<typeof buildPolicyPerformanceReport>>,
  limit: number,
  cursor: PolicyPerformanceCursor | null,
) {
  const compare = compareUnicodeCodePoints;
  const rows = [...report.rows].sort((a, b) => compare(a.name, b.name) || compare(a.productId, b.productId));
  const filtered = cursor
    ? rows.filter((row) => compare(row.name, cursor.name) > 0 || (row.name === cursor.name && compare(row.productId, cursor.productId) > 0))
    : rows;
  const selected = filtered.slice(0, limit + 1);
  const hasMore = selected.length > limit;
  const pageRows = selected.slice(0, limit);
  const last = pageRows.at(-1);
  const nextCursor = hasMore && last
    ? Buffer.from(JSON.stringify({ name: last.name, productId: last.productId })).toString('base64url')
    : null;
  return {
    ...report,
    rows: pageRows,
    page: { limit, totalCount: rows.length, hasMore, nextCursor },
  };
}

export async function buildPolicyPerformancePage(now: Date, limit: number, cursor: PolicyPerformanceCursor | null) {
  if (!isDbSyncActive()) return paginatePolicyPerformanceReport(await buildPolicyPerformanceReport(now), limit, cursor);

  const result = await listPolicyPerformancePageDb({ now, limit, cursor });
  if (!result) throw new Error('PostgreSQL is unavailable for policy-performance pagination');
  const nextCursor = result.page.nextCursor
    ? Buffer.from(JSON.stringify(result.page.nextCursor)).toString('base64url')
    : null;
  return {
    report: 'policy_performance' as const,
    trackingStart: result.trackingStart,
    generatedAt: now.toISOString(),
    method: POLICY_PERFORMANCE_METHOD,
    assumption: POLICY_PERFORMANCE_ASSUMPTION,
    totals: result.totals,
    rows: result.rows,
    page: { ...result.page, nextCursor },
  };
}

export type ReportDto =
  | Awaited<ReturnType<typeof buildMonthlySalesReport>>
  | Awaited<ReturnType<typeof buildAnnualPurchasesReport>>
  | ReturnType<typeof buildInventoryEvaluationReport>
  | Awaited<ReturnType<typeof buildSpendingReport>>
  | Awaited<ReturnType<typeof buildDemandForecastReport>>
  | Awaited<ReturnType<typeof buildPolicyPerformanceReport>>;
