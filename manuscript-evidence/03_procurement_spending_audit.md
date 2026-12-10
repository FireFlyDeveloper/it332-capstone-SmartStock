# Procurement and reference-price audit — partial

**Status:** Code updated and locally verified; authentic client-level procurement evidence remains incomplete. This report does not certify any live database totals or deployed UI state.

## Scope and terminology

SmartStock now distinguishes two separate monetary concepts:

1. **Estimated current inventory value at reference selling prices.** For product *i*, the report calculates `roundTwo(current_stock_i × product.price_i)`. `product.price` is the catalog selling-price field; this result is a reference-price estimate, not recorded procurement/acquisition expenditure, purchase cost, or realized sales. The implementation is `backend/src/reports/service.ts:118–140`.
2. **Recorded annual purchase cost.** The annual-purchases/spending report aggregates inbound stock movements using recorded `quantity × unit_cost`. Receipts without a recorded unit cost contribute to unpriced-receipt counts/quantities and are excluded from recorded cost totals. It does not estimate those unknown costs from selling prices. See `backend/src/db/postgresStore.ts:185–199, 230–239, 665–667`, and report aggregation in `backend/src/reports/service.ts:81–110, 143–183`.

The second calculation must not be described as a reference-selling-price estimate: doing so would misstate what the database value represents. Therefore the exact reference-price disclaimer is attached to inventory-valuation displays/exports, while annual-purchase exports use a separate recorded-cost/unpriced-receipts disclosure.

## Implemented labels and disclosures

- Inventory screen labels catalog `costPrice` as **Reference Cost** and `price` as **Reference Selling Price**; an absent cost is shown as `—`, not as a zero-price observation (`frontend/src/pages/Inventory.tsx`).
- Reports identifies the catalog valuation as **Inventory Value Estimate** and shows the required text: “Monetary values are based on reference selling prices and do not represent actual procurement or acquisition expenditures.” (`frontend/src/pages/Reports.tsx`).
- Shared disclosure constants and report routing are in `backend/src/reports/exporters/disclosures.ts`. The exact reference-price disclaimer is emitted for inventory-evaluation CSV, XLSX, and PDF exports (`csv.ts:16–27`, `xlsx.ts:25–52`, `pdf.ts:122–133`). Purchase/spending reports receive the distinct recorded-cost disclosure.
- The report UI's printable summary includes the valuation disclaimer and separates recorded purchase-cost coverage (`frontend/src/pages/Reports.tsx`, printable-report builder).
- The AI prompt describes stock-at-reference-selling-price values as estimates and explicitly says they are not actual procurement/acquisition expenditures (`backend/src/ai/prompts.ts`, `SECTION_RULES` and `buildInsightPrompt`).

## Verification

Verified on the current local working tree before commit `5ff224b767571789e3aa8119c7048c7a1e436472` (`Clarify reference-price procurement estimates`):

- Backend focused exporter tests: `npx vitest run src/reports/exporters/csv.test.ts src/reports/exporters/pdf.test.ts src/reports/exporters/xlsx.test.ts` — **3 files / 8 tests passed**.
- Frontend focused tests: `npx vitest run src/pages/reportFinancialDisclosures.test.ts src/pages/inventoryReferencePrices.test.ts` — **2 files / 2 tests passed**.
- Backend `npm run build` — passed.
- Frontend `npm run build` — passed with Vite's existing advisory that one minified chunk exceeds 500 kB.
- `git diff --cached --check` passed before commit.

Exporter tests use isolated DTO fixtures to assert labels/disclaimer presence. One fixture's stock-value arithmetic is 2 units × 75 reference-price units = 150; this is test-only arithmetic, **not** a Glassram client computation, database observation, or representative business result.

## Evidence not yet available

- No authentic Glassram source workbook plus source-to-database mapping is available to compute and independently reconcile a representative client product/receipt. Consequently, this report intentionally contains no purported client spending total or client-side manual computation.
- No sample client-derived CSV/XLSX/PDF export or screenshots are included yet. Automated tests establish exporter output structure only; they do not establish deployed rendering or client-data provenance.
- The separate annual recorded-cost report does not carry the exact reference-selling-price disclaimer because its values are based on recorded receipt unit costs. The UI/export copy instead states that unpriced receipts are excluded and not estimated. If a manuscript requirement insists that this exact reference-price disclaimer appear inside the annual recorded-cost report, obtain approval to resolve the semantic conflict before relabeling actual recorded costs as estimates.
