# 07 — System verification (verified source slice)

**Verification date:** 2026-12-11
**Scope:** Dean comments 35, 42, 74–75, public tracking privacy and newly generated order-reference unpredictability, comment 91 movement/availability context, comments 90/122 forecast-history and low-stock policy, and code-level SES requirements in comments 105–109 and 111–120. This is a verified code/evidence slice, not a complete system verification or deployment certification.

## Comment 35 — Candidate database schema export

A schema-only export was captured from the local candidate PostgreSQL database to `manuscript-evidence/exports/smartstock-candidate-schema.sql`; the capture identity, catalog counts, command scope, and verification boundary are documented in `manuscript-evidence/exports/smartstock-candidate-schema-metadata.md`. The read-only catalog query reported 39 tables, 559 columns, 39 primary-key constraints, and 53 foreign-key constraints outside system schemas. The dump contains schema DDL, not table rows, and is not claimed to be the production/Glassram schema. The candidate stack and volume are identified in the metadata file; the separate SmartStock Pipeline database was not queried.

## Comment 42 — Opening stock quantities

Read-only inspection on 2026-12-11 identified backend Compose project `it332-capstone-smartstock-candidate`, database `smartstock`, and PostgreSQL volume `smartstock-candidate-postgres-data`. The candidate contained 359 product rows (358 not soft-deleted; 39 had zero current stock). Its `inventory_policy_history` table contained 359 `baseline` events with `is_simulated = false`, one per product ID, all recorded on 2026-11-22. All 359 IDs joined to current products; none of the baseline `stock_after` quantities equaled the current product stock. The export query was:

```sql
SELECT product_id, stock_after, threshold_after, recorded_at, event_type, is_simulated
FROM inventory_policy_history
WHERE event_type = 'baseline' AND is_simulated IS FALSE
ORDER BY product_id;
```

The `false` marker is not source authentication, and this candidate's data is not proven to be Glassram's client inventory.

The exact first-recorded candidate baseline rows are exported in `manuscript-evidence/exports/candidate_first_recorded_stock_baseline.csv` (359 rows; product ID, baseline stock/threshold, timestamp, event type, simulation flag). The file is permission-restricted (`0600`). This export is **candidate system-history evidence only**, not verified client opening stock or physical inventory. No physical count sheet was available, so Comment 53 reconciliation remains open. See `GAPS_AND_LIMITATIONS.md`.

The live candidate `products` table did not contain the source checkout's `unit_kind` column during this inspection; the migration/deployment state therefore remains unverified.

## Comment 74 — Public tracking privacy

The public tracking route is registered by `backend/src/tracking/routes.ts` and handled by `backend/src/tracking/controller.ts:12–19`, which resolves an order by its public reference and serializes `toPublicTrackingOrder`. The allow-list in `backend/src/tracking/privacy.ts:10–39` now includes only the public reference, delivery date, order/payment statuses, totals, and item display fields. It does not include the recipient name, phone, delivery address, internal order ID, product IDs, timestamps, or refund fields. Name masking and address summarization were removed because partial names/addresses still disclose personal information.

The public tracking page (`frontend/src/pages/Tracking.tsx:19–33,279–284`) no longer defines or renders customer-name/address fields. It displays a privacy notice instead. The route tests (`backend/src/tracking/tracking.test.ts:27–69,78–107`) check that customer name, phone, full address, internal identifiers, timestamps, and refund details are absent from the serialized response.

**Residual exposure:** The public response still exposes order status/date, item names and quantities, payment status, and monetary totals to anyone who possesses a valid reference. This slice does not change that existing product behavior. A reference should therefore be treated as a bearer capability and not posted publicly.

## Comment 75 — Newly generated tracking references

`backend/src/orders/reference.ts:7–10` creates references as `SS-<UTC year>-<24 uppercase hexadecimal characters>`, using `crypto.randomBytes(12)` (96 bits of randomness). The 32-character result fits `orders.order_no VARCHAR(32)` in `db/schema.sql:347–349`. `backend/src/orders/store.ts:85–91` uses this helper for in-memory generated references; both PostgreSQL order-creation paths use it when no internal reference was explicitly supplied (`backend/src/db/postgresStore.ts:2197–2202,2240–2251`). The public authenticated order-creation parser (`backend/src/orders/service.ts:99–126`) does not accept a caller-supplied reference, so new API-created records receive a backend-generated value. Database uniqueness remains enforced by the existing unique constraint.

Existing references are not rotated: legacy records, seed fixtures, internal imports/tests, and already-issued tracking links may retain older sequential references. No data was mutated to re-key them. The secure-random guarantee in this change applies to newly generated references through the public order-creation path.

Replacing sequential references exposed an implicit ordering dependency: historical list order was effectively lexical by sequence. The in-memory store now returns orders chronologically with stable insertion-order ties (`backend/src/orders/store.ts:103–107`), and PostgreSQL hydration orders records by `created_at, id` (`backend/src/db/postgresStore.ts:43–46`). A delivery integration test caught the regression; the ordering adjustment preserves chronology without using the opaque public token as a sort key.

## Comment 91 — Movement with current availability context

`backend/src/analytics/analytics.ts:425–443,472–514` retains the movement-speed rule based on recorded outbound quantity in the selected period and the configured per-unit cutoff, while adding current on-hand stock, the product restock point, and an availability state to each product row. The states are: `out_of_stock` when current stock is zero or less; `low_stock` when stock is positive and at or below the restock point; otherwise `adequate`. The movement classification itself is not changed by this snapshot.

The PostgreSQL page query (`backend/src/db/postgresStore.ts:806–873`) now selects `products.stock` and `products.threshold` separately from the movement cutoff parameter, and returns those fields through the same API shape used by the in-memory path. The UI (`frontend/src/pages/Analytics.tsx:729,757–770`; response type in `frontend/src/api.ts:398–415`) shows current stock/restock point and current availability beside outbound quantity and movement speed. Its note warns that low current stock may constrain observed movement and that the snapshot is not a historical stockout adjustment. Local implementation and test slice was committed as `f36f9eb` (`Show current availability beside product movement`).

**Interpretation limit:** This adds present-day availability context; it does not reconstruct whether the product was in stock during each historical movement period, nor does it calculate a stockout-adjusted demand rate. Historical availability records and client validation are still required for that stronger claim. No authentic client figures were used to validate this behavior.

## Comments 90 and 122 — Insufficient history with independent low-stock assessment

For each product, the in-memory forecast path requires at least three distinct positive-sales months before calculating SES forecast or recommended order quantity (`backend/src/analytics/analytics.ts:1013–1027`). With fewer months, both forecast and recommendation remain `null`, and the product remains `insufficient_history`; if current stock is at or below its restock point, `policyAssessment` is still `below_reorder_point`. Products above the restock point remain `insufficient_history`, not a zero-demand forecast or a restock recommendation. The report summary counts low-stock products independently of forecast availability (`backend/src/analytics/analytics.ts:1033–1036`).

The PostgreSQL query applies the same precedence and independently aggregates `below_reorder_point` (`backend/src/db/postgresStore.ts:1219–1230`). Regression cases cover insufficient-history products both below and above their restock point, and the SQL assertion checks low-stock policy assessment for sparse history. These are deterministic unit/mocked-query tests; they do not establish a live database or client-data result. The Analytics forecast rows continue to present only forecastable products; this code slice verifies the underlying status and summary contract, not a client-data screenshot or deployed UI behavior.

Locally committed as `d75aa69` (`Keep low-stock status when forecasts lack history`).

## Comments 105–109 and 111–120 — SES code-level behavior

`backend/src/analytics/analytics.ts:947–959` explicitly documents and implements deterministic initialization `F1 = A1`, followed by the SES recurrence, with a two-decimal model result. The default is α = 0.3. The forecast report uses the preceding complete UTC-month history window and requires positive sales in at least three months (`:1000, 1028, 1041`). The assumption string distinguishes the two-decimal model value from the display value (`:998`).

Forecast display rounding is shared and upward (`Math.ceil`) for discrete units, including `sheet` and `sheets`; continuous units retain their precision (`backend/src/analytics/analytics.ts:962–969`, `frontend/src/utils/forecastQuantity.ts:1–16`). The Analytics page's unit classifier delegates to that shared list (`frontend/src/pages/Analytics.tsx:16, 40–43`). Report forecast rows apply the display helper without changing the underlying forecast calculation (`backend/src/reports/service.ts:219–221`).

The in-memory rolling backtest builds each target from its preceding history window and excludes the target month and later data (`backend/src/analytics/analytics.ts:1084–1092`). Regression assertions change the target actual and later-month quantity independently and confirm the target forecast is unchanged (`backend/src/analytics/analytics.test.ts:493–527`). PostgreSQL query assertions cover first-month initialization, the α = 0.3 recurrence, and the current-UTC-month cutoff (`backend/src/db/postgresStore.demandForecast.test.ts:66–71, 134`). These SQL assertions use a mocked query client; a live PostgreSQL parity run was not performed.

The source-level SES initialization, display rounding, and leakage-test slice was committed locally as `b2c1a3b` (`Define SES initialization and discrete forecast rounding`). Rolling baseline/WAPE and the forecast comparison chart were committed locally as `d6710d6` (`Add forecast accuracy chart and baseline metrics`). The original Glassram workbook and verified row mapping remain unavailable, so there is no authentic-client step-by-step calculation, alpha-selection/test-period result, MAE/WAPE, or evaluation workbook. Synthetic fixtures are not client evidence. See `02_ses_forecasting_report.md` and `GAPS_AND_LIMITATIONS.md`.

## Rolling backtest baseline and WAPE

The rolling backtest exposes a previous-month-naive forecast (`F_t = A_{t-1}`) per target alongside SES. Summary MAE and WAPE use the same eligible completed target months; WAPE is total absolute error divided by total actual quantity and is unavailable when that denominator is zero (`backend/src/analytics/analytics.ts:1051–1142`). `DemandForecastEvidence` displays actuals, SES, the previous-month baseline, and the metrics, with current-month-to-date sales shown separately from completed-month scoring (`frontend/src/components/DemandForecastEvidence.tsx:106–143`; page integration at `frontend/src/pages/Analytics.tsx:811–853`). This implementation was committed locally as `d6710d6`. The test fixtures are synthetic and are not client evidence.

## Verification commands and results

- Backend focused tests: `npx vitest run src/delivery/delivery.test.ts src/orders/orders.test.ts src/orders/reference.test.ts src/db/postgresStore.orders.test.ts src/tracking/tracking.test.ts` — **5 files, 29 tests passed**. The PostgreSQL transaction test uses a mocked client; it verifies the transaction persists the generated opaque reference, not live PostgreSQL deployment behavior.
- Backend full suite: `npm test` — **49 files, 273 tests passed** in the current working tree on 2026-12-10; other uncommitted working-tree edits were present, so this is not commit-isolated.
- Backend TypeScript build: `npm run build` — **passed** after the final source/test changes.
- Frontend tests: `npm test` — **17 files, 51 tests passed** in the current working tree on 2026-12-10; other uncommitted working-tree edits were present, so this is not commit-isolated.
- Frontend production build: `npm run build` — **passed**, with the existing Vite warning that the minified JavaScript chunk exceeds 500 kB.
- Whitespace check: `git diff --check` — **passed** after the ordering regression fix.
- Movement availability focused backend tests: `npm --prefix backend exec -- vitest run src/analytics/analytics.test.ts src/db/postgresStore.monthlyMovement.test.ts` — **2 files, 45 tests passed**; mocked PostgreSQL mapping is not a live database integration test.
- Movement availability frontend test: `npm --prefix frontend exec -- vitest run src/pages/analyticsMovementAvailability.test.ts` — **1 file, 1 test passed**.
- Backend build after the movement change: `npm --prefix backend run build` — **passed**.
- Frontend build after the movement change: `npm --prefix frontend run build` — **passed**, with the Vite chunk-size warning above 500 kB.
- Forecast-history/low-stock regression tests: `npm --prefix backend exec -- vitest run src/analytics/analytics.test.ts src/db/postgresStore.demandForecast.test.ts` — **2 files, 47 tests passed**; SQL behavior was verified with a mocked query client, not a live PostgreSQL service.
- SES/report focused tests: `npm exec -- vitest run src/analytics/analytics.test.ts src/db/postgresStore.demandForecast.test.ts src/reports/reports.test.ts` from `backend/` — **passed**; the SQL checks are mocked-query assertions.
- Forecast-quantity/chart focused tests: `npm exec -- vitest run src/utils/forecastQuantity.test.ts src/components/DemandForecastEvidence.test.tsx` from `frontend/` — **2 files, 8 tests passed**. The chart/modal integration is committed locally as `d6710d6`; this does not establish a browser session or deployed API parity.
- Backend TypeScript build after the forecast-policy change: `npm --prefix backend run build` — **passed**.
- `git diff --check` and `git diff --cached --check` — **passed** before the forecast-policy commit.

## Verification boundary

These checks validate source behavior and local tests only. The running application was not restarted or exercised for this change, and no deployed commit/configuration correspondence was established. Existing stored references and any independently exposed public route aliases require a separate data/runtime review before claiming that every historical reference is unpredictable.
