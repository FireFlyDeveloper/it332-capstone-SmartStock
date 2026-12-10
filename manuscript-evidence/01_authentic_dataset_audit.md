# Authentic historical sales dataset audit

## Conclusion

**No original Glassram historical sales workbook or other independently authenticated client source was located in the supplied attachment directory or confirmed in the local database.** Therefore, this evidence package does not claim that any observed rows are the authentic Glassram history, and no client SES evaluation or accuracy metric is reported here.

## Local sources inspected

| Source | Observed data | Evidentiary status |
|---|---|---|
| PostgreSQL `public.orders` / `public.order_items` | 496 rows with `is_simulated = FALSE` (496 live, 494 delivered); delivered lines cover 1,523 rows and 249 products. Delivered-order creation timestamps ranged from 2026-10-01 through 2026-11-23. | Local operational records, not independently authenticated as the original client history. The `FALSE` flag alone does not establish provenance for legacy records. |
| PostgreSQL `public.orders` / `public.order_items` | 6,383 rows with `is_simulated = TRUE` (6,383 live, 5,973 delivered); 12,379 delivered lines across 60 products. Recorded creation timestamps ranged from 2025-11-01 through 2026-11-20. | Explicitly simulated records; excluded from forecast and sales analytics after the code changes documented below. |
| PostgreSQL `workbook_import` projection | One stored source-file record (788,729 bytes); 493 normalized orders, 1,522 normalized item rows, and 248 products. Normalized dates span 2026-10-01 through 2026-10-16. | Provenance not verified. This is a staging/projection dataset, not interchangeable with `public.orders`; the inspected source-order-number join returned zero matches. Do not treat it as the original Glassram workbook without confirming its source bytes and client provenance. |
| Historical seed source at `HEAD` | `backend/src/db/seedData.ts` declares 120 products; parsing its literal order array found 120 orders, 9 delivery-date months (2025-11 through 2026-07), and 48 distinct products in order lines. | Seed/demo data, not client evidence. The source comment claims “360 Orders,” which does not match the parsed 120 order rows and should not be repeated as an observed count. |

## Previous seed/demo data procedure

Git history contains `scripts/generate-seed.mjs`. It reads `frontend/src/data/mockData.ts`, parses `initialProducts`, `initialOrders`, and `initialDeliveries`, maps mock order/payment statuses into backend enums, and serializes the mapped arrays into `backend/src/db/seedData.ts`. It also generates stock movements: two inbound restocks per product and outbound movements from non-cancelled mock orders. The historical source therefore documents a mock-data-to-seed transformation, not a verified client-data import. The seed file's order array covers nine delivery-date months: November–December 2025 and January–July 2026, and its order lines touch 48 products.

## Code change: simulated-order exclusion

The current code now carries `orders.is_simulated` into the `Order` model and applies `is_simulated = FALSE` to demand-forecast history/backtest queries and analytics/report/dashboard sales aggregates. The in-memory analytics builders likewise skip explicitly simulated orders. New orders are explicitly created as non-simulated; the SQL schema and migration add a non-null Boolean with default `FALSE`.

Important limitation: the migration deliberately does **not** relabel existing rows. Legacy rows default to non-simulated unless their provenance is independently verified, so a false flag is not proof of authenticity. The exclusion guarantees only that rows explicitly marked simulated are omitted. Do not claim all legacy/demo records are correctly labeled until their provenance is reconciled.

## Verification

- Backend focused regression and SQL tests: 6 test files, 56 tests passed.
- Backend full test suite: 44 files, 254 tests passed after the final simulated-record exclusion edits.
- Backend TypeScript build: passed after the final code edits.
- Frontend tests: 13 files, 39 tests passed; frontend production build succeeded with a chunk-size warning.
- Current full-suite recheck on 2026-12-10: backend `npm test` passed 49 files / 273 tests; frontend `npm test` passed 17 files / 51 tests after explicit unit-kind classification and AI forecast-payload coverage changes were added. Other uncommitted working-tree edits were present, so these results are not commit-isolated. Backend and frontend production builds passed; the frontend build retained the >500 kB chunk-size advisory. This recheck validates code/test fixtures, not authentic client provenance, a live PostgreSQL run, or deployment behavior.

See `GAPS_AND_LIMITATIONS.md` for the source records needed to finish the authentic-data analysis.
