/**
 * API client. Defaults to same-origin requests so the Vite dev proxy can
 * forward API calls to the Hono backend without browser CORS failures.
 *
 * The bearer token is set via `setAuthToken` (called from AuthContext on
 * login/load) so page code can call `apiFetch` without thinking about
 * auth headers.
 *
 * Author: Kim Eduard Saludes (original), adapted for the multi-team project
 * Last touched: 2026-07-17
 */

import type { BackendOrder, BackendOrderStatus } from './components/orderMapper'
import type { Delivery, Product } from './types'

const API_BASE = ((import.meta.env.VITE_API_BASE as string | undefined)?.trim().replace(/\/+$/, '')) ?? ''

// Token store. Updated via setAuthToken(). The apiFetch helper reads this
// and adds the Authorization header automatically.
let authToken: string | null = null

export function setAuthToken(token: string | null): void {
  authToken = token
}

export function getAuthToken(): string | null {
  return authToken
}

export interface ApiError extends Error {
  status: number
}

export interface ApiFetchInit extends RequestInit {
  auth?: boolean
}

function buildAuthHeaders(initHeaders: HeadersInit | undefined, includeJson: boolean): Record<string, string> {
  const headers: Record<string, string> = {
    ...(includeJson ? { 'Content-Type': 'application/json' } : {}),
    ...(initHeaders as Record<string, string> | undefined),
  }
  if (authToken && !headers['Authorization']) {
    headers['Authorization'] = `Bearer ${authToken}`
  }
  return headers
}

async function raiseApiError(res: Response): Promise<never> {
  let message = `Request failed: ${res.status}`
  try {
    const body = (await res.json()) as { error?: string }
    if (body.error) message = body.error
  } catch {
    /* ignore parse failure */
  }
  const err = new Error(message) as ApiError
  err.status = res.status
  throw err
}

export async function apiFetch<T>(path: string, init: ApiFetchInit = {}): Promise<T> {
  const { auth = true, ...requestInit } = init
  const headers = auth
    ? buildAuthHeaders(requestInit.headers, true)
    : { 'Content-Type': 'application/json', ...(requestInit.headers as Record<string, string> | undefined) }

  const res = await fetch(`${API_BASE}${path}`, {
    ...requestInit,
    headers,
  })
  if (!res.ok) await raiseApiError(res)
  return res.json() as Promise<T>
}

export async function apiFetchBlob(path: string, init: ApiFetchInit = {}): Promise<Response> {
  const { auth = true, ...requestInit } = init
  const headers = auth ? buildAuthHeaders(requestInit.headers, false) : requestInit.headers
  const res = await fetch(`${API_BASE}${path}`, {
    ...requestInit,
    headers,
  })
  if (!res.ok) await raiseApiError(res)
  return res
}

export type ApiRole = 'admin' | 'staff'

export interface ApiUser {
  id: string
  email: string
  name: string
  role: ApiRole
  createdAt?: string
}

export interface ManagedStaff {
  id: string
  email: string
  name: string
  role: 'staff'
  createdAt: string
}

export interface DailySalesOrder {
  id: string
  referenceNumber: string
  customerName: string
  items: { productId: string; name: string; quantity: number; unitPrice: number; lineTotal: number }[]
  total: number
  paidAmount: number
  refundedAmount: number
  paymentStatus: 'unpaid' | 'partial' | 'paid' | 'refunded'
  orderStatus: 'processing' | 'in_transit' | 'delivered' | 'cancelled'
  createdAt: string
}

export interface DailySalesSummary {
  date: string
  recordedOrderCount?: number
  orderCount: number
  cancelledOrderCount: number
  statusCounts?: { processing: number; inTransit: number; delivered: number; cancelled: number }
  paymentCounts?: { paid: number; partial: number; unpaid: number; refunded: number }
  grossSales: number
  collectedAmount: number
  refundsAmount: number
  netCollectedAmount: number
  orders: DailySalesOrder[]
  page: {
    limit: number
    totalCount: number
    hasMore: boolean
    nextCursor: string | null
  }
}

export interface DemandForecastProduct {
  productId: string; sku: string; name: string; category: string; unit: string; currentStock: number; reorderPoint: number;
  price: number;
  history: { month: string; quantity: number }[]; positiveMonths: number; forecastQuantity: number | null;
  status: 'available' | 'insufficient_history'; stockCoverageDays: number | null; recommendedOrderQuantity: number | null;
  policyAssessment: 'below_reorder_point' | 'below_forecast' | 'adequate' | 'insufficient_history'
}
export interface DemandForecastResponse {
  method: 'simple_exponential_smoothing'; alpha: number; horizonMonths: number; minimumPositiveMonths: number; generatedAt: string; historyMonths: number; assumption: string;
  products: DemandForecastProduct[]; summary: Record<string, number>
}

export interface PurchaseAnalyticsResponse {
  year: number; totalSpend: number; totalReferenceValue: number; pricedReceiptCount: number; unpricedReceiptCount: number; unpricedQuantity: number;
  referencePricedReceiptCount: number; referenceUnpricedReceiptCount: number; referenceUnpricedQuantity: number;
  groups: { materialType: string; supplier: string; productId: string; productName: string; sku: string; unit: string; transactionCount: number; totalQuantity: number; totalCost: number; referenceSellingPrice: number | null; estimatedReferenceValue: number | null; unpricedReceiptCount: number; unpricedQuantity: number }[]
}

export interface PolicyPerformancePeriod {
  startedAt: string
  endedAt: string | null
  reorderPoint: number
  trackingDays: number
  timeWeightedAverageOnHand: number | null
  daysAtOrBelowReorderPoint: number
  percentTimeAtOrBelowReorderPoint: number | null
  outOfStockDays: number
}

export interface PolicyPerformanceProduct {
  productId: string
  sku: string
  name: string
  unit: string
  currentStock: number
  currentReorderPoint: number
  trackingStartedAt: string | null
  policyPeriods?: PolicyPerformancePeriod[]
  trackingDays: number
  timeWeightedAverageOnHand: number | null
  daysAtOrBelowReorderPoint: number
  percentTimeAtOrBelowReorderPoint: number | null
  outOfStockDays: number
  reorderPointChanges: number
  status: 'at_or_below_reorder_point' | 'above_reorder_point'
}

export interface PolicyPerformanceResponse {
  generatedAt: string
  trackingStart: string | null
  method: string
  assumption: string
  totals: {
    products: number
    productsWithHistory: number
    trackingDays: number
    outOfStockProductCount: number
    reorderPointChanges: number
  }
  rows: PolicyPerformanceProduct[]
}

export interface LoginResponse {
  token: string
  user: ApiUser
}

export interface MeResponse {
  user: ApiUser
}

export function loginRequest(email: string, password: string): Promise<LoginResponse> {
  return apiFetch<LoginResponse>('/auth/login', {
    method: 'POST',
    auth: false,
    body: JSON.stringify({ email, password }),
  })
}

export function getMe(): Promise<MeResponse> {
  return apiFetch<MeResponse>('/auth/me')
}

export async function logoutRequest(): Promise<void> {
  await apiFetch<{ ok: boolean }>('/auth/logout', { method: 'POST' })
}

export interface AnalyticsSalesTrend {
  month: string
  transactionCount: number
  cancelledTransactionCount: number
  nonCancelledTransactionCount: number
  grossOrderValue: number
  grossSales: number
}

export type DashboardSalesRange = '6M' | '1Y' | 'ALL'
export interface NotificationFeedItem {
  id: string
  type: 'stock' | 'order' | 'delivery'
  severity: 'critical' | 'warning' | 'info' | 'success'
  title: string
  message: string
  contextLabel: string
  link: string
}

export interface NotificationsPageResponse {
  items: NotificationFeedItem[]
  page: { limit: number; totalCount: number; hasMore: boolean; nextCursor: string | null }
  summary: { totalCount: number; unreadCount: number }
}

export function getNotificationsPage(options: {
  limit?: number
  cursor?: string | null
  readIds?: string[]
  dismissedIds?: string[]
  unreadOnly?: boolean
} = {}): Promise<NotificationsPageResponse> {
  return apiFetch<NotificationsPageResponse>('/notifications/page', {
    method: 'POST',
    body: JSON.stringify(options),
  })
}

export function getNotificationChanges(knownIds: string[], dismissedIds: string[]): Promise<{ items: NotificationFeedItem[] }> {
  return apiFetch<{ items: NotificationFeedItem[] }>('/notifications/changes', {
    method: 'POST',
    body: JSON.stringify({ knownIds, dismissedIds }),
  })
}

export function getNotificationIds(dismissedIds: string[]): Promise<{ ids: string[] }> {
  return apiFetch<{ ids: string[] }>('/notifications/ids', {
    method: 'POST',
    body: JSON.stringify({ dismissedIds }),
  })
}

export interface AnalyticsOrderSummary {
  totalOrderCount: number
  averageOrderValue: number
  topSellingItems: Array<{ productId: string; name: string; quantity: number; category: string }>
  mostOrderedItems: Array<{ name: string; category: string; stock: number; unitsOrdered: number; status: string }>
  leastOrderedItems: Array<{ name: string; category: string; stock: number; unitsOrdered: number; status: string }>
  orderedQuantities: Record<string, number>
  priceComparisonByProduct: Array<{
    productId: string
    name: string
    category: string
    unit: string
    quantitySold: number
    averageSellingUnitPrice: number
    actualSellingRevenue: number
    currentListedUnitPrice: number | null
    currentListedValue: number | null
    listedPriceDifference: number | null
  }>
  salesTrendData: Array<{
    month: string
    sales: number
    orders: number
    grossOrderValue: number
    grossSales: number
    cancelledOrders: number
    nonCancelledOrders: number
  }>
}

export function getAnalyticsOrderSummary(options: { fromDate?: string | null; toDate?: string | null } = {}): Promise<AnalyticsOrderSummary> {
  const params = new URLSearchParams()
  if (options.fromDate) params.set('fromDate', options.fromDate)
  if (options.toDate) params.set('toDate', options.toDate)
  const query = params.toString()
  return apiFetch<AnalyticsOrderSummary>(`/analytics/orders/summary${query ? `?${query}` : ''}`)
}

export interface DashboardOrderSummary {
  activeOrderCount: number
  orderStatusCounts: Array<{ status: string; count: number }>
  topItems: Array<{
    productId: string
    name: string
    category: Product['category'] | null
    unit: string | null
    quantity: number
  }>
}

export interface DashboardActivityRecord {
  id: string
  kind: 'order_recorded' | 'stock_movement'
  occurredAt: string
  referenceNumber: string
  orderStatus?: string
  customerName?: string
  orderTotal?: number
  movementType?: 'inbound' | 'outbound'
  productId?: string
  productName?: string
  unit?: string
  quantity?: number
}

export interface AnalyticsPurchaseMetric {
  materialType: string
  supplier: string
  transactionCount: number
  totalQuantity: number
  totalCost: number
}

export interface AnalyticsMovementMetric {
  month: string
  quantity: number
  classification: 'fast_moving' | 'slow_moving'
}

export interface AnalyticsItemMovement {
  productId: string
  name: string
  sku: string
  category: Product['category']
  unit: string
  status: Product['status']
  quantity: number
  threshold: number
  classification: 'fast_moving' | 'slow_moving'
}

export interface AnalyticsItemMovementPage {
  period: { fromDate: string | null; toDate: string | null }
  threshold: number
  rows: AnalyticsItemMovement[]
  summary: { productCount: number; fastMovingCount: number; slowMovingCount: number; outboundByUnit: Array<{ unit: string; quantity: number }> }
  page: { limit: number; totalCount: number; hasMore: boolean; nextCursor: string | null }
}

export interface AnalyticsForecastResponse {
  alpha: number
  forecast: number
}

export type AnalyticsInsightKey =
  | 'monthlySalesTransactions'
  | 'annualPurchasedMaterials'
  | 'inventoryMovement'
  | 'demandForecast'
  | 'stockPolicyPerformance'
  | 'orderRecordsPerMonth'
  | 'monthlyGrossOrderValue'
  | 'topOrderedProducts'
  | 'stockStatus'
  | 'stockAtListedPricesByCategory'
  | 'mostOrderedProducts'
  | 'fewestOrderedProducts'
  | 'salesEstimateNextMonth'
  | 'stockAlerts'

export interface AnalyticsInsightsResponse {
  summary: string
  recommendations: string[]
  risks: string[]
  interpretations: Record<AnalyticsInsightKey, string>
  confidence: 'low' | 'medium' | 'high'
  source: 'hermes'
}

export function getDashboardOrderSummary(): Promise<DashboardOrderSummary> {
  return apiFetch<DashboardOrderSummary>('/analytics/dashboard-order-summary')
}

export function getAnalyticsSalesTrends(range?: DashboardSalesRange): Promise<AnalyticsSalesTrend[]> {
  const query = range ? `?range=${encodeURIComponent(range)}` : ''
  return apiFetch<AnalyticsSalesTrend[]>(`/analytics/sales-trends${query}`)
}

export function getDashboardRecentActivity(limit = 6): Promise<DashboardActivityRecord[]> {
  return apiFetch<DashboardActivityRecord[]>(`/analytics/recent-activity?limit=${encodeURIComponent(String(limit))}`)
}

export interface ReportOrdersSummary {
  totalOrders: number
  totalSales: number
  completedCount: number
  pendingOrders: number
  statusCounts: { completed: number; inProgress: number; pending: number; cancelled: number }
  paymentCounts: { paid: number; pending: number; partial: number; refunded: number }
}

export function getReportOrdersSummary(options: { fromDate?: string | null; toDate?: string | null } = {}): Promise<ReportOrdersSummary> {
  const params = new URLSearchParams()
  if (options.fromDate) params.set('fromDate', options.fromDate)
  if (options.toDate) params.set('toDate', options.toDate)
  const query = params.toString()
  return apiFetch<ReportOrdersSummary>(`/reports/orders/summary${query ? `?${query}` : ''}`)
}

export interface PurchaseAnalyticsPageResponse extends PurchaseAnalyticsResponse {
  estimateFormula: string
  estimateDisclaimer: string
  page: { limit: number; totalCount: number; hasMore: boolean; nextCursor: string | null }
}

export function getAnalyticsPurchasesPage(options: { year?: number; limit?: number; cursor?: string | null } = {}): Promise<PurchaseAnalyticsPageResponse> {
  const params = new URLSearchParams()
  if (options.year !== undefined) params.set('year', String(options.year))
  if (options.limit !== undefined) params.set('limit', String(options.limit))
  if (options.cursor) params.set('cursor', options.cursor)
  return apiFetch<PurchaseAnalyticsPageResponse>(`/analytics/purchases/page?${params.toString()}`)
}

export async function getAnalyticsPurchases(year: number): Promise<PurchaseAnalyticsResponse> {
  const groups = await apiFetch<PurchaseAnalyticsResponse['groups']>(`/analytics/purchases?year=${encodeURIComponent(String(year))}`)
  return { year, groups, totalSpend: groups.reduce((sum, row) => sum + row.totalCost, 0),
    totalReferenceValue: groups.reduce((sum, row) => sum + (row.estimatedReferenceValue ?? 0), 0),
    referencePricedReceiptCount: groups.reduce((sum, row) => sum + (row.referenceSellingPrice === null ? 0 : row.transactionCount), 0),
    referenceUnpricedReceiptCount: groups.reduce((sum, row) => sum + (row.referenceSellingPrice === null ? row.transactionCount : 0), 0),
    referenceUnpricedQuantity: groups.reduce((sum, row) => sum + (row.referenceSellingPrice === null ? row.totalQuantity : 0), 0),
    unpricedReceiptCount: groups.reduce((sum, row) => sum + row.unpricedReceiptCount, 0),
    unpricedQuantity: groups.reduce((sum, row) => sum + row.unpricedQuantity, 0),
    pricedReceiptCount: groups.reduce((sum, row) => sum + row.transactionCount - row.unpricedReceiptCount, 0) }
}

export function getDemandForecast(historyMonths = 12): Promise<DemandForecastResponse> {
  return apiFetch<DemandForecastResponse>(`/analytics/demand-forecast?historyMonths=${encodeURIComponent(String(historyMonths))}`)
}

export interface DemandForecastPageResponse extends DemandForecastResponse {
  page: { limit: number; totalCount: number; hasMore: boolean; nextCursor: string | null }
}

export function getDemandForecastPage(options: { historyMonths?: number; limit?: number; cursor?: string | null; includeInsufficientHistory?: boolean } = {}): Promise<DemandForecastPageResponse> {
  const params = new URLSearchParams({ historyMonths: String(options.historyMonths ?? 12) })
  if (options.limit !== undefined) params.set('limit', String(options.limit))
  if (options.cursor) params.set('cursor', options.cursor)
  if (options.includeInsufficientHistory) params.set('includeInsufficientHistory', 'true')
  return apiFetch<DemandForecastPageResponse>(`/analytics/demand-forecast/page?${params.toString()}`)
}

export interface DemandForecastBacktestPeriod {
  month: string
  positiveHistoryMonths: number
  forecastQuantity: number | null
  actualQuantity: number
  absoluteError: number | null
}

export interface DemandForecastBacktestResponse {
  productId: string
  method: 'simple_exponential_smoothing'
  alpha: number
  historyMonths: number
  minimumPositiveMonths: number
  salesDateBasis: 'delivered_order_created_month_utc'
  generatedAt: string
  periods: DemandForecastBacktestPeriod[]
  summary: { evaluatedMonths: number; meanAbsoluteError: number | null }
}

export function getDemandForecastBacktest(options: { productId: string; months?: number; historyMonths?: number }): Promise<DemandForecastBacktestResponse> {
  const params = new URLSearchParams({ productId: options.productId })
  if (options.months !== undefined) params.set('months', String(options.months))
  if (options.historyMonths !== undefined) params.set('historyMonths', String(options.historyMonths))
  return apiFetch<DemandForecastBacktestResponse>(`/analytics/demand-forecast/backtest?${params.toString()}`)
}

export interface PolicyPerformancePageResponse extends PolicyPerformanceResponse {
  page: { limit: number; totalCount: number; hasMore: boolean; nextCursor: string | null }
}

export function getPolicyPerformancePage(options: { limit?: number; cursor?: string | null } = {}): Promise<PolicyPerformancePageResponse> {
  const params = new URLSearchParams()
  if (options.limit !== undefined) params.set('limit', String(options.limit))
  if (options.cursor) params.set('cursor', options.cursor)
  const query = params.toString()
  return apiFetch<PolicyPerformancePageResponse>(`/reports/policy-performance/page${query ? `?${query}` : ''}`)
}

export function getPolicyPerformance(): Promise<PolicyPerformanceResponse> {
  return apiFetch<PolicyPerformanceResponse>('/reports/policy-performance')
}

export interface ManagedStaffPage {
  staff: ManagedStaff[]
  page: { limit: number; totalCount: number; hasMore: boolean; nextCursor: string | null }
}

export function getStaffPage(options: { limit?: number; cursor?: string | null } = {}): Promise<ManagedStaffPage> {
  const params = new URLSearchParams()
  if (options.limit !== undefined) params.set('limit', String(options.limit))
  if (options.cursor) params.set('cursor', options.cursor)
  const search = params.toString()
  const query = search ? `?${search}` : ''
  return apiFetch<ManagedStaffPage>(`/auth/staff${query}`)
}
export async function createStaff(input: { email: string; name: string; password: string }): Promise<ManagedStaff> {
  return (await apiFetch<{ staff: ManagedStaff }>('/auth/staff', { method: 'POST', body: JSON.stringify(input) })).staff
}
export async function updateStaff(id: string, input: { email?: string; name?: string; password?: string }): Promise<ManagedStaff> {
  return (await apiFetch<{ staff: ManagedStaff }>(`/auth/staff/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(input) })).staff
}
export function deleteStaff(id: string): Promise<{ ok: boolean }> {
  return apiFetch<{ ok: boolean }>(`/auth/staff/${encodeURIComponent(id)}`, { method: 'DELETE' })
}

export interface DailySalesPageOptions {
  limit?: number
  cursor?: string | null
  status?: 'all' | DailySalesOrder['orderStatus']
  search?: string
}

export interface OrdersPageOptions {
  limit?: number
  cursor?: string | null
  status?: 'all' | BackendOrderStatus
  search?: string
  fromDate?: string | null
  toDate?: string | null
}

export interface OrdersPageResponse {
  orders: BackendOrder[]
  page: { limit: number; totalCount: number; hasMore: boolean; nextCursor: string | null }
  summary: { pendingCount: number; inProgressCount: number; completedCount: number }
}

export function getOrdersPage(options: OrdersPageOptions = {}): Promise<OrdersPageResponse> {
  const params = new URLSearchParams()
  if (options.limit !== undefined) params.set('limit', String(options.limit))
  if (options.cursor) params.set('cursor', options.cursor)
  if (options.status) params.set('status', options.status)
  if (options.search?.trim()) params.set('search', options.search.trim())
  if (options.fromDate) params.set('from', options.fromDate)
  if (options.toDate) params.set('to', options.toDate)
  return apiFetch<OrdersPageResponse>(`/orders/page?${params.toString()}`)
}

export interface DeliveryPageItem extends Delivery {
  customerName: string
  customerPhone: string
  referenceNumber: string
  deliveryDate: string
  createdAt: string
}

export interface DeliveriesPageResponse {
  items: DeliveryPageItem[]
  page: { limit: number; totalCount: number; hasMore: boolean; nextCursor: string | null }
  summary: { totalCount: number; pendingCount: number; inTransitCount: number; deliveredCount: number }
}

export function getDeliveriesPage(options: {
  limit?: number
  cursor?: string | null
  status?: 'all' | 'pending' | 'in_transit' | 'delivered'
  scheduledDate?: string
} = {}): Promise<DeliveriesPageResponse> {
  const params = new URLSearchParams()
  if (options.limit !== undefined) params.set('limit', String(options.limit))
  if (options.cursor) params.set('cursor', options.cursor)
  if (options.status) params.set('status', options.status)
  if (options.scheduledDate) params.set('scheduledDate', options.scheduledDate)
  return apiFetch<DeliveriesPageResponse>(`/deliveries?${params.toString()}&mode=page`)
}

export interface ProductsPageResponse {
  items: Product[]
  page: { limit: number; totalCount: number; hasMore: boolean; nextCursor: string | null }
  summary: {
    totalProducts: number
    glassCount: number
    aluminumCount: number
    lowStockCount: number
    outOfStockCount: number
    totalInventoryValue: number
    glassInventoryValue: number
    aluminumInventoryValue: number
    accessoryInventoryValue: number
    activeProductCount: number
    activeGlassCount: number
    activeAluminumCount: number
    activeAccessoryCount: number
    activeLowStockCount: number
    healthyStockCount: number
    lowStockStatusCount: number
    criticalStockCount: number
    stockAlertProducts: {
      outOfStock: { id: string; name: string; stock: number; unit: string; threshold: number } | null
      critical: { id: string; name: string; stock: number; unit: string; threshold: number } | null
      low: { id: string; name: string; stock: number; unit: string; threshold: number } | null
    }
  }
}

export function getProductsPage(options: {
  limit?: number
  cursor?: string | null
  category?: 'all' | 'glass' | 'aluminum' | 'accessory'
  stock?: 'all' | 'low' | 'healthy'
  search?: string
} = {}): Promise<ProductsPageResponse> {
  const params = new URLSearchParams({ mode: 'page' })
  if (options.limit !== undefined) params.set('limit', String(options.limit))
  if (options.cursor) params.set('cursor', options.cursor)
  if (options.category) params.set('category', options.category)
  if (options.stock) params.set('stock', options.stock)
  if (options.search?.trim()) params.set('q', options.search.trim())
  return apiFetch<ProductsPageResponse>(`/products?${params.toString()}`)
}

export function getDailySales(date: string, options: DailySalesPageOptions = {}): Promise<DailySalesSummary> {
  const params = new URLSearchParams({ date });
  if (options.limit !== undefined) params.set('limit', String(options.limit));
  if (options.cursor) params.set('cursor', options.cursor);
  if (options.status) params.set('status', options.status);
  if (options.search?.trim()) params.set('q', options.search.trim());
  return apiFetch<DailySalesSummary>(`/daily-sales?${params.toString()}`)
}

export function getAnalyticsMovement(threshold: number): Promise<AnalyticsMovementMetric[]> {
  return apiFetch<AnalyticsMovementMetric[]>(`/analytics/movement?threshold=${encodeURIComponent(String(threshold))}`)
}

export function getAnalyticsItemMovementPage(options: { month?: string; fromDate?: string; toDate?: string; allTime?: boolean; threshold?: number; limit?: number; cursor?: string | null } = {}): Promise<AnalyticsItemMovementPage> {
  const params = new URLSearchParams()
  if (options.month) params.set('month', options.month)
  if (options.fromDate) params.set('fromDate', options.fromDate)
  if (options.toDate) params.set('toDate', options.toDate)
  if (options.allTime) params.set('scope', 'all')
  if (options.threshold !== undefined) params.set('threshold', String(options.threshold))
  if (options.limit !== undefined) params.set('limit', String(options.limit))
  if (options.cursor) params.set('cursor', options.cursor)
  return apiFetch<AnalyticsItemMovementPage>(`/analytics/movement/items?${params.toString()}`)
}

export interface AnalyticsMonthlyMovementResponse {
  period: { startMonth: string; endMonth: string; months: number }
  months: string[]
  units: string[]
  rows: Array<{
    month: string
    unit: string
    inboundQuantity: number
    outboundQuantity: number
    inboundMovementCount: number
    outboundMovementCount: number
  }>
}

export function getAnalyticsMonthlyMovement(months = 12): Promise<AnalyticsMonthlyMovementResponse> {
  return apiFetch<AnalyticsMonthlyMovementResponse>(`/analytics/movement/monthly?months=${encodeURIComponent(String(months))}`)
}

export function getAnalyticsForecast(quantities: number[], alpha = 0.35): Promise<AnalyticsForecastResponse> {
  return apiFetch<AnalyticsForecastResponse>('/analytics/forecast', {
    method: 'POST',
    body: JSON.stringify({ quantities, alpha }),
  })
}

export interface AnalyticsInsightsCriteria {
  fromDate?: string
  toDate?: string
  threshold: number
}

export function getAnalyticsInsights(criteria: AnalyticsInsightsCriteria): Promise<AnalyticsInsightsResponse> {
  const params = new URLSearchParams()
  if (criteria.fromDate) params.set('fromDate', criteria.fromDate)
  if (criteria.toDate) params.set('toDate', criteria.toDate)
  params.set('threshold', String(criteria.threshold))
  return apiFetch<AnalyticsInsightsResponse>(`/analytics/insights?${params.toString()}`)
}

export interface WebPushSubscriptionData {
  endpoint: string
  expirationTime?: number | null
  keys: { p256dh: string; auth: string }
}

export interface WebPushPreferences {
  lowStockAlerts: boolean
  orderStatusUpdates: boolean
  deliveryDispatches: boolean
}

export interface WebPushConfig {
  configured: boolean
  publicKey: string | null
}

export function getWebPushConfig(): Promise<WebPushConfig> {
  return apiFetch<WebPushConfig>('/notifications/push/config')
}

export function saveWebPushSubscription(subscription: WebPushSubscriptionData, preferences: WebPushPreferences): Promise<{ ok: boolean }> {
  return apiFetch<{ ok: boolean }>('/notifications/push/subscriptions', {
    method: 'POST',
    body: JSON.stringify({ subscription, preferences }),
  })
}

export function deleteWebPushSubscription(endpoint: string): Promise<{ ok: boolean }> {
  return apiFetch<{ ok: boolean }>('/notifications/push/subscriptions', {
    method: 'DELETE',
    body: JSON.stringify({ endpoint }),
  })
}

export function sendWebPushTest(): Promise<{ ok: boolean; sent: number }> {
  return apiFetch<{ ok: boolean; sent: number }>('/notifications/push/test', {
    method: 'POST',
    body: JSON.stringify({}),
  })
}
