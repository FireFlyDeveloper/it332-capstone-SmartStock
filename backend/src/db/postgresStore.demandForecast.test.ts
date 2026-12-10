import { beforeEach, describe, expect, it, vi } from 'vitest';

const database = vi.hoisted(() => ({ query: vi.fn(), available: true }));

vi.mock('./client.js', () => ({
  getPool: () => database.available ? { query: database.query } : null,
}));

import { listDemandForecastPageDb, listDemandForecastMonthlyHistoryDb } from './postgresStore.js';

const forecastRow = (product_id: string, name: string, forecast_quantity: number) => ({
  product_id,
  sku: `SKU-${product_id}`,
  name,
  category: 'glass',
  unit: 'sheet',
  unit_kind: 'discrete',
  stock: 8,
  threshold: 5,
  price: 125,
  history: [
    { month: '2025-01', quantity: 2 }, { month: '2025-02', quantity: 0 },
    { month: '2025-03', quantity: 4 }, { month: '2025-04', quantity: 1 },
  ],
  current_month_to_date_quantity: 7,
  positive_months: 3,
  forecast_quantity,
  status: 'available',
  stock_coverage_days: 40,
  recommended_order_quantity: 0,
  policy_assessment: 'adequate',
});

describe('PostgreSQL demand forecast cursor query', () => {
  beforeEach(() => {
    database.available = true;
    vi.clearAllMocks();
  });

  it('returns only the requested eligible page and full forecast totals', async () => {
    const now = new Date('2025-05-15T12:00:00.000Z');
    database.query.mockResolvedValue({ rows: [{
      product_count: 3,
      available_forecasts: 3,
      insufficient_history: 0,
      below_reorder_point: 1,
      recommended_order_quantity: 12,
      total_count: 3,
      page_items: [forecastRow('p-1', 'Alpha', 2), forecastRow('p-2', 'Beta', 3)],
    }] });

    const result = await listDemandForecastPageDb({ now, historyMonths: 4, limit: 1, cursor: null });

    expect(result).toMatchObject({
      products: [{
        productId: 'p-1', name: 'Alpha', price: 125, currentStock: 8, reorderPoint: 5,
        history: [{ month: '2025-01', quantity: 2 }, { month: '2025-02', quantity: 0 }, { month: '2025-03', quantity: 4 }, { month: '2025-04', quantity: 1 }],
        currentMonthToDateQuantity: 7,
        positiveMonths: 3, forecastQuantity: 2, status: 'available', unitKind: 'discrete', stockCoverageDays: 40,
        recommendedOrderQuantity: 0, policyAssessment: 'adequate',
      }],
      summary: { productCount: 3, availableForecasts: 3, insufficientHistory: 0, unitClassificationRequired: 0, belowReorderPoint: 1, recommendedOrderQuantity: 12 },
      page: { limit: 1, totalCount: 3, hasMore: true, nextCursor: { name: 'Alpha', productId: 'p-1' } },
    });
    const [sql, values] = database.query.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain('jsonb_array_elements(COALESCE(o.items');
    expect(sql).toContain("o.order_status = 'delivered'");
    expect(sql).toContain('o.is_simulated = FALSE');
    expect(sql).toContain('WITH RECURSIVE bounds');
    expect(sql).toContain('WHERE month_number = 1');
    expect(sql).toContain('quantity::double precision AS forecast');
    expect(sql).toContain('0.3::double precision * n.quantity + 0.7::double precision * f.forecast');
    expect(sql).toContain('p.unit_price AS price');
    expect(sql).toContain('p.unit_kind');
    expect(sql).toContain('unit_kind IS NOT NULL');
    expect(sql).toContain('COUNT(*) FILTER (WHERE unit_kind IS NULL)::int AS unit_classification_required');
    expect(sql).toContain('current_month_order_lines');
    expect(sql).toContain('o.created_at < $1::timestamptz');
    expect(sql).toContain('ORDER BY name COLLATE "C" ASC, product_id COLLATE "C" ASC');
    expect(sql).toContain('LIMIT $5');
    expect(values).toEqual([now, 4, null, null, 2]);
  });

  it('reports unmapped catalog units separately and excludes them from forecast rows', async () => {
    database.query.mockResolvedValue({ rows: [{
      product_count: 4,
      available_forecasts: 2,
      insufficient_history: 1,
      unit_classification_required: 1,
      below_reorder_point: 1,
      recommended_order_quantity: 12,
      total_count: 2,
      page_items: [],
    }] });

    const result = await listDemandForecastPageDb({
      now: new Date('2025-05-15T12:00:00.000Z'), historyMonths: 4, limit: 10, cursor: null,
    });

    expect(result?.products).toEqual([]);
    expect(result?.summary).toMatchObject({
      productCount: 4, availableForecasts: 2, insufficientHistory: 1, unitClassificationRequired: 1,
    });
    const [sql] = database.query.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain('CASE WHEN positive_months >= 3 AND unit_kind IS NOT NULL THEN forecast_quantity END');
    expect(sql).toContain("WHEN unit_kind IS NULL THEN 'unit_classification_required'");
    expect(sql).toContain('WHERE forecast_quantity IS NOT NULL');
  });

  it('advances the composite cursor and preserves global summary on the last page', async () => {
    const now = new Date('2025-05-15T12:00:00.000Z');
    database.query.mockResolvedValue({ rows: [{
      product_count: 3,
      available_forecasts: 3,
      insufficient_history: 0,
      below_reorder_point: 1,
      recommended_order_quantity: 12,
      total_count: 3,
      page_items: [forecastRow('p-3', 'Zulu', 1)],
    }] });

    const result = await listDemandForecastPageDb({ now, historyMonths: 4, limit: 1, cursor: { name: 'Beta', productId: 'p-2' } });

    expect(result?.products.map(({ productId }) => productId)).toEqual(['p-3']);
    expect(result?.summary).toEqual({ productCount: 3, availableForecasts: 3, insufficientHistory: 0, unitClassificationRequired: 0, belowReorderPoint: 1, recommendedOrderQuantity: 12 });
    expect(result?.page).toEqual({ limit: 1, totalCount: 3, hasMore: false, nextCursor: null });
    const [, values] = database.query.mock.calls[0] as [string, unknown[]];
    expect(values).toEqual([now, 4, 'Beta', 'p-2', 2]);
  });

  it('counts below-restock products even when their forecast history is insufficient', async () => {
    database.query.mockResolvedValue({ rows: [{
      product_count: 1,
      available_forecasts: 0,
      insufficient_history: 1,
      below_reorder_point: 1,
      recommended_order_quantity: 0,
      total_count: 0,
      page_items: [],
    }] });

    const result = await listDemandForecastPageDb({ now: new Date('2025-05-15T12:00:00.000Z'), historyMonths: 4, limit: 25, cursor: null });

    expect(result?.summary).toEqual({ productCount: 1, availableForecasts: 0, insufficientHistory: 1, unitClassificationRequired: 0, belowReorderPoint: 1, recommendedOrderQuantity: 0 });
    expect(result?.page.totalCount).toBe(0);
    const [sql] = database.query.mock.calls[0] as [string, unknown[]];
    expect(sql).toMatch(/CASE WHEN stock <= threshold THEN 'below_reorder_point'\s+WHEN positive_months < 3 THEN 'insufficient_history'/);
    expect(sql).toContain("COUNT(*) FILTER (WHERE policy_assessment = 'below_reorder_point')::int AS below_reorder_point");
  });

  it('loads only aggregate monthly sales for one product without exposing order records', async () => {
    const now = new Date('2026-11-20T08:00:00.000Z');
    database.query.mockResolvedValue({ rows: [{
      product_id: 'p-1',
      monthly_history: [{ month: '2026-09', quantity: 12 }, { month: '2026-10', quantity: 8 }],
    }] });

    const result = await listDemandForecastMonthlyHistoryDb({ now, productId: 'p-1', backtestMonths: 6, historyMonths: 12 });

    expect(result).toEqual([{ month: '2026-09', quantity: 12 }, { month: '2026-10', quantity: 8 }]);
    const [sql, values] = database.query.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain("o.order_status = 'delivered'");
    expect(sql).toContain('o.is_simulated = FALSE');
    expect(sql).toContain("o.created_at < (bounds.current_month AT TIME ZONE 'UTC')");
    expect(sql).toContain("o.created_at >= (bounds.start_month AT TIME ZONE 'UTC')");
    expect(sql).toContain("item.value->>'productId' = $2::text");
    expect(sql).toContain('date_trunc(\'month\', (o.created_at AT TIME ZONE \'UTC\'))');
    expect(sql).not.toContain('customer_name');
    expect(values).toEqual([now, 'p-1', 18]);
  });

  it('returns an empty monthly history for an unknown product and null when PostgreSQL is unavailable', async () => {
    database.query.mockResolvedValue({ rows: [] });
    await expect(listDemandForecastMonthlyHistoryDb({ now: new Date(), productId: 'missing', backtestMonths: 6, historyMonths: 12 })).resolves.toEqual([]);
    database.available = false;
    await expect(listDemandForecastMonthlyHistoryDb({ now: new Date(), productId: 'p-1', backtestMonths: 6, historyMonths: 12 })).resolves.toBeNull();
  });

  it('returns null when PostgreSQL is unavailable', async () => {
    database.available = false;
    await expect(listDemandForecastPageDb({ now: new Date(), historyMonths: 12, limit: 25, cursor: null })).resolves.toBeNull();
    expect(database.query).not.toHaveBeenCalled();
  });
});
