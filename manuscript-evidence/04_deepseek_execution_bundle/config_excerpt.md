# AI configuration and provenance excerpt

**Status:** Source contract plus read-only local candidate runtime configuration only. The deployed runtime/provider identity is not verified, and no DeepSeek request was executed.

## Source configuration and request contract

- Backend reads `HERMES_API_KEY`, `HERMES_API_BASE_URL`, and `HERMES_MODEL` in `backend/src/ai/config.ts`.
- `HERMES_MODEL` defaults to `smartstockanalytics` when unset. `HERMES_API_BASE_URL` has no source-code default; the backend requires it to be configured.
- API keys are not reproduced here. No `.env` file was read.
- The client sends an OpenAI-compatible `POST` to the configured base URL’s `chat/completions` endpoint, with the configured model, JSON-schema response format, temperature `0.2`, tools disabled, and a 120-second timeout (`backend/src/ai/hermes.ts`).
- Successful insight responses return the exact configured model identifier used for the request and the UI labels it **Configured model** (`backend/src/ai/insights.ts`, `frontend/src/pages/Analytics.tsx`; local commit `0f6477f`). This identifies the configured model string only; it does not authenticate the provider or prove that the model is DeepSeek.
- The existing `source: "hermes"` field is a code-level marker, not independently verified provider provenance.
- The system prompt now states that priced receipt costs exclude unpriced receipts and are not a complete acquisition-expenditure total, that inventory values based on reference selling prices are estimates rather than actual procurement/acquisition expenditures, and that a forecast withheld for insufficient history or missing unit classification is not zero demand (`backend/src/ai/hermes.ts`; commits `67660b7`, `6f93a93`). `system_prompt.txt` reflects this source wording. The user prompt has corresponding financial and forecast-availability framing in `backend/src/ai/prompts.ts`.
- `user_prompt.txt` records the source-level user instructions, including the current forecast-availability rules, but intentionally omits the runtime-appended `JSON.stringify(payload)`. It is not an exact captured outbound message; the real business payload remains unavailable and is not replaced with example values.

## Payload schema and data minimization

The source builder sends a bounded aggregate object with the `SafeInsightPayload` shape in `backend/src/ai/types.ts` (not raw order or movement records):

| Top-level field | Business fields sent |
|---|---|
| `sales` | `period.fromDate/toDate`; `orderCount`; `averageOrderValue`; `grossSales`; `bucketsWithSales`; `trend.direction/changePercent/previousSales/recentSales` |
| `purchases` | `period.fromDate/toDate`; `recordedCost`; `pricedReceipts`; `unpricedReceipts` |
| `movement` | `selectedPeriod.fromDate/toDate/basis`; `selectedTotalsByUnit[]` (`unit/inbound/outbound/inboundCount/outboundCount`); `selectedOmittedUnitGroups`; `monthlyWindow.startMonth/endMonth/months[]` (`month/byUnit[].unit/inbound/outbound`); `monthlyOmittedUnitGroups`; `classification.fromDate/toDate/threshold/productCount/fastMovingCount/slowMovingCount` |
| `inventory` | `productCount`; `activeProductCount`; `activeLowStockCount`; `lowStockCount`; `outOfStockCount`; `healthyStockCount`; `criticalStockCount`; `lowStockStatusCount`; `totalInventoryValue`; `glassInventoryValue`; `aluminumInventoryValue`; `activeOutOfStockCount`; `activeCriticalStockCount`; `activeLowAlertCount` |
| `forecast` | `targetPeriod`; `productsWithEstimate`; `totalProducts`; `productsWithoutEstimate`; `productsWithInsufficientHistory`; `productsRequiringUnitClassification`; `estimatesByUnit[]` (`unit/quantity`); `belowReorderPoint`; `recommendedOrderByUnit[]` (`unit/quantity`); `omittedUnitGroups`. The two reason counts may overlap. |
| `monthlySales` | `period.fromDate/toDate`; `rangeTotals.orderRecords/grossOrderValue/averageGrossOrderValue`; `monthlyWindow.startMonth/endMonth/includedMonths/omittedMonths`; `byMonth[]` (`month/orderRecords/grossOrderValue`) |
| `annualMaterials` | `year`; `periodBasis`; `byCategory[]` (`category/recordedCost/pricedReceipts/unpricedReceipts`); `quantityByCategoryAndUnit[]` (`category/unit/quantity`); `omittedUnitGroups` |
| `orderRankings` | `selectedRangeTopByUnit[]`, `allTimeMostByUnit[]`, `allTimeFewestByUnit[]` (`unit/items[]` with `label/category/unit/orderedQuantity/currentStock/stockStatus`); `omittedUnitGroups.selectedRangeTop/allTimeMost/allTimeFewest` |
| `policyPerformance` | `period.fromDate/toDate/basis`; `productsWithHistory`; `trackedProductDays`; `productsWithReorderPointChanges`; `reorderPointChanges`; `timeAtOrBelowReorderPointPercent`; `outOfStockProductDays`; `productsCompared`; `comparisonPairs`; `averageTimeAtOrBelowDeltaPoints`; `averageOutOfStockDaysPer30Delta`; `averageOnHandDeltaByUnit[]` (`unit/quantity`); `omittedUnitGroups` |

Ranked items include bounded product display labels as business context; they do not include product IDs or SKUs. The source-level test in `backend/src/ai/ai.test.ts` attaches synthetic email, password, session-token, and API-token canaries to an order fixture, then verifies they are absent from both the built aggregate payload and serialized outgoing user prompt. Existing assertions also cover customer name/phone/address, order references, supplier names, raw history, IDs/SKUs, and credential-key names. Commits `55dce33`, `67660b7`, and `6f93a93` contain the privacy tests, procurement wording, and forecast-availability contract. This verifies source/test behavior only: no exact client payload, live request, or provider response was captured; `payload_input.json` remains a non-capture status record.

## Running local candidate observation (read-only; December 10, 2026)

- Target: backend service in Compose project `it332-capstone-smartstock-candidate`; its source/build correspondence to this checkout is unverified.
- `HERMES_MODEL=smartstockanalytics`; `HERMES_API_BASE_URL=http://172.29.0.1/v1`; `HERMES_API_KEY` was present (value neither displayed nor recorded).
- No inference request was made: the configured alias, key-presence flag, and private gateway address do not establish the upstream provider or authorize sending unverified client data.

## What this does not establish

The candidate container's image/source correspondence to this checkout is unverified. The deployed commit, production environment, authenticated upstream provider, and successful DeepSeek response remain unverified. `smartstockanalytics` is only a configured alias; it is not evidence of DeepSeek. No credentials are included.