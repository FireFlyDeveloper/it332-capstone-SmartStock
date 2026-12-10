# SES forecasting implementation and evaluation status

**Recorded:** 2026-12-10

**Status:** Code Updated; authentic-client evaluation and workbook blocked on source provenance.

## Data-provenance gate

The original Glassram historical workbook and an independently verified source-to-database mapping were not available in the inspected workspace. Existing local records, non-simulated flags, seed files, and the candidate database do not establish authentic client provenance. Accordingly, this report contains no client-derived sales totals, product examples, sensitivity results, MAE/WAPE, or forecast workbook. The required `02_SES_Forecasting_Evaluation.xlsx` was not generated. See `01_authentic_dataset_audit.md` and `GAPS_AND_LIMITATIONS.md` before using any local data in the manuscript.

## Verified code contract

- **Initialization and recurrence:** `simpleExponentialSmoothingForecast` defaults to α = 0.3, initializes the first level as the first observed quantity (`F1 = A1`), applies the SES recurrence to subsequent observations, and returns the final forecast rounded to two decimal places (`backend/src/analytics/analytics.ts:948–960`). The initialization and unit-display contract are also stated in the source assumption text (`:999`).
- **Forecast window and eligibility:** The in-memory report builds complete UTC month keys and requires positive sales in at least three distinct months before making a one-month forecast (`backend/src/analytics/analytics.ts:1001–1004, 1025–1041`). Ineligible estimates remain unavailable rather than becoming zero. Low-stock assessment remains independent of forecast eligibility (see `07_system_verification.md`, comments 90/122).
- **Backtest leakage boundary:** Each complete target month is fitted from the configured preceding history window; the target month and later months are not included (`backend/src/analytics/analytics.ts:1099–1112`). Regression tests prove that changing the target actual or a later-month value does not change the earlier target's forecast and that the order-derived backtest matches the monthly-history builder (`backend/src/analytics/analytics.test.ts:538–572`).
- **PostgreSQL query shape:** The recursive query seeds from month 1 and applies the same α = 0.3 recurrence; the source order CTE excludes simulated/non-delivered records and bounds months to the requested history window before the current UTC month (`backend/src/db/postgresStore.ts:1173–1183, 1205–1216`). Tests assert the seed, recurrence, simulated exclusion, and monthly-history lower/upper bounds (`backend/src/db/postgresStore.demandForecast.test.ts:66–78, 161–166`). These are mocked-query assertions; no live PostgreSQL execution is claimed.
- **Displayed forecast quantities and unit classification:** The model retains two-decimal precision. Display and suggested-restock quantities are rounded upward for discrete units; continuous units preserve the model's decimal precision. Standard mappings are deliberately limited to `pcs`, `unit`, and `sheet` (discrete) and `sqm`, `meter`, and `length` (continuous). Other labels are never inferred: Inventory requires an explicit discrete/continuous choice, and unmapped products receive no forecast or suggested-restock quantity (`backend/src/inventory/unitKind.ts`; `frontend/src/utils/unitKind.ts`; `frontend/src/utils/forecastQuantity.ts`; `backend/src/analytics/analytics.ts`; `backend/src/reports/service.ts`). Low-stock status remains independent of forecast eligibility. The additive schema change is in `db/migrations/20261210_add_product_unit_kind.sql`; it has not been applied to a database, so PostgreSQL runtime/deployment behavior is unverified.

The code-level SES initialization, display rounding, and leakage-test slice is committed locally as `b2c1a3b` (`Define SES initialization and discrete forecast rounding`). A rolling-backtest baseline/WAPE and forecast comparison chart are committed locally as `d6710d6` (`Add forecast accuracy chart and baseline metrics`). Additional parity/query-window tests are in local commit `8601a9f`. Commit `f1ecf89` adds explicit unit-kind classification, persistence, unmapped-quantity withholding, and unit-aware display. None of these commits has been pushed or deployed.

## Rolling backtest comparison and chart

The backtest now records a previous-month-naive forecast for each target month (`F_t = A_{t-1}`) alongside SES. SES and baseline MAE/WAPE use the identical eligible completed target months; the API returns eligible-month count and total actual quantity. WAPE is calculated as the sum of absolute errors divided by the sum of target actual quantities, multiplied by 100; it remains unavailable when the denominator is zero (`backend/src/analytics/analytics.ts:1051–1142`). The chart UI presents actual sales, SES, the previous-month baseline, the MAE/WAPE summaries, and current-month-to-date actual sales separately; current-month actuals are excluded from historical fitting and error scoring (`frontend/src/components/DemandForecastEvidence.tsx:106–143`, `frontend/src/pages/Analytics.tsx:811–853`). Discrete forecast values are rounded upward for display, while backtest errors use the unrounded two-decimal SES calculation.

The chart and rolling baseline/WAPE implementation was committed locally as `d6710d6`. Its test fixtures are synthetic implementation fixtures, not Glassram records. They do not provide client forecast-accuracy evidence, alpha selection, or independent-test performance.

## Verification

- Backend full suite: `npm test` from `backend/` — **49 files, 273 tests passed** (current working tree; includes other uncommitted edits).
- Frontend full suite: `npm test` from `frontend/` — **17 files, 51 tests passed** (current working tree).
- Focused SES/backtest tests: **2 files, 48 tests passed**; order-derived and monthly-history builders match for the same fixture. PostgreSQL query bounds are checked with a mocked client only, not a live database.
- Backend TypeScript build: `npm run build` from `backend/` — passed.
- Frontend production build: `npm run build` from `frontend/` — passed with the existing warning that a minified bundle chunk exceeds 500 kB.
- Explicit unit-mapping slice: backend `npx vitest run src/inventory/unitKind.test.ts src/inventory/inventory.test.ts src/analytics/analytics.test.ts src/db/postgresStore.demandForecast.test.ts` — **4 files, 70 tests passed**; frontend `npx vitest run src/utils/forecastQuantity.test.ts src/components/DemandForecastEvidence.test.tsx` — **2 files, 11 tests passed**. PostgreSQL tests use mocks; no live database or migration run was performed.

These are source/unit/build checks. They do not validate authentic client sales, forecast accuracy on Glassram data, a live database execution, deployed configuration, or production behavior.

## Inputs still required to complete the workbook

1. The original Glassram workbook/source bytes and client confirmation of provenance.
2. A verified mapping from source sales rows to canonical orders/items, including the treatment of legacy and simulated rows.
3. Approved representative products and distinct alpha-selection and independent test periods, supported by enough complete monthly history.
4. An authorized, verified data snapshot from which monthly sales, SES step calculations, SES-versus-naive errors, MAE, and WAPE can be computed.

Once those inputs are available, build the eight requested workbook sheets and embedded Forecast vs. Actual chart from that same verified snapshot, then capture the workbook and application screenshots. Until then, those client-data evidence items remain **Needs Manual Input**; synthetic unit-test fixtures are not substitutes.
