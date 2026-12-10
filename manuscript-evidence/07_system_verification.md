# 07 — System verification (verified source slice)

**Verification date:** 2026-12-10
**Scope:** Dean comments 74–75, public tracking privacy and newly generated order-reference unpredictability. This is a verified code slice, not a complete system verification or deployment certification.

## Comment 74 — Public tracking privacy

The public tracking route is registered by `backend/src/tracking/routes.ts` and handled by `backend/src/tracking/controller.ts:12–19`, which resolves an order by its public reference and serializes `toPublicTrackingOrder`. The allow-list in `backend/src/tracking/privacy.ts:10–39` now includes only the public reference, delivery date, order/payment statuses, totals, and item display fields. It does not include the recipient name, phone, delivery address, internal order ID, product IDs, timestamps, or refund fields. Name masking and address summarization were removed because partial names/addresses still disclose personal information.

The public tracking page (`frontend/src/pages/Tracking.tsx:19–33,279–284`) no longer defines or renders customer-name/address fields. It displays a privacy notice instead. The route tests (`backend/src/tracking/tracking.test.ts:27–69,78–107`) check that customer name, phone, full address, internal identifiers, timestamps, and refund details are absent from the serialized response.

**Residual exposure:** The public response still exposes order status/date, item names and quantities, payment status, and monetary totals to anyone who possesses a valid reference. This slice does not change that existing product behavior. A reference should therefore be treated as a bearer capability and not posted publicly.

## Comment 75 — Newly generated tracking references

`backend/src/orders/reference.ts:7–10` creates references as `SS-<UTC year>-<24 uppercase hexadecimal characters>`, using `crypto.randomBytes(12)` (96 bits of randomness). The 32-character result fits `orders.order_no VARCHAR(32)` in `db/schema.sql:347–349`. `backend/src/orders/store.ts:85–91` uses this helper for in-memory generated references; both PostgreSQL order-creation paths use it when no internal reference was explicitly supplied (`backend/src/db/postgresStore.ts:2197–2202,2240–2251`). The public authenticated order-creation parser (`backend/src/orders/service.ts:99–126`) does not accept a caller-supplied reference, so new API-created records receive a backend-generated value. Database uniqueness remains enforced by the existing unique constraint.

Existing references are not rotated: legacy records, seed fixtures, internal imports/tests, and already-issued tracking links may retain older sequential references. No data was mutated to re-key them. The secure-random guarantee in this change applies to newly generated references through the public order-creation path.

## Verification commands and results

- Backend focused tests: `npx vitest run src/orders/orders.test.ts src/orders/reference.test.ts src/tracking/tracking.test.ts src/db/postgresStore.orders.test.ts` — **4 files, 19 tests passed**. The PostgreSQL transaction test uses a mocked client; it verifies the transaction persists the generated opaque reference, not live PostgreSQL deployment behavior.
- Backend TypeScript build: `npm run build` — **passed**.
- Frontend tests: `npm test` — **15 files, 41 tests passed**.
- Frontend production build: `npm run build` — **passed**, with the existing Vite warning that the minified JavaScript chunk exceeds 500 kB.
- Whitespace check: `git diff --check` — **passed**.

## Verification boundary

These checks validate source behavior and local tests only. The running application was not restarted or exercised for this change, and no deployed commit/configuration correspondence was established. Existing stored references and any independently exposed public route aliases require a separate data/runtime review before claiming that every historical reference is unpredictable.
