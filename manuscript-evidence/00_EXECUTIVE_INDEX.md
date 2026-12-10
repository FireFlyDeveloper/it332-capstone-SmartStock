# SmartStock Dean-comment evidence index

Status meanings: **Complete** = acceptance evidence verified; **Code Updated** = an implementation slice was changed and tested, but required manuscript/client evidence is still incomplete; **Needs Manual Input** = missing external records, authorized provider execution, or test conditions prevent completion. No item is marked Complete solely from repository prose.

| Dean comment(s) | Status | Evidence / remaining requirement |
|---|---|---|
| 93–96 | Code Updated | `01_authentic_dataset_audit.md`; simulated-order provenance and exclusion are committed as `a8ae9fc1d859b9692ad9466e8f0a99a39c3bcccc`. Original Glassram workbook and legacy provenance reconciliation are still needed. |
| 105–109, 111–120 | Needs Manual Input | `GAPS_AND_LIMITATIONS.md`; authentic source, client product selection, alpha-selection/test periods and actual workbook calculations are unavailable. |
| 82–85, 130 | Code Updated | `03_procurement_spending_audit.md`; reference-price labels, the exact inventory-valuation disclaimer, PDF/CSV/XLSX disclosures, and AI prompt framing are implemented and locally tested in `5ff224b`. Privacy-safe local UI crops of the Inventory reference-price headers and Reports estimate-title/disclaimer are in `MANUAL_SCREENSHOT_CHECKLIST.md`. Authentic client computation, full numerical report screenshot/export, and manuscript resolution of recorded-cost vs. reference-price wording remain pending. |
| 126–130, 135 | Needs Manual Input | `04_deepseek_execution_bundle/` contains source-level config/prompt excerpts and explicit `not_captured` status records; no authentic payload or genuine DeepSeek response is claimed. The successful-response UI now labels the configured model string (`0f6477f`), but that is not provider proof. Verify original Glassram provenance and deployed provider configuration, then capture an authorized live response and reconcile its numbers. |
| 131–134 | Needs Manual Input | `05_ai_resilience_and_benchmarks.md` and `06_testing_evidence.md` record verified mocked/unit behavior and local builds; the backend full suite passed 48 files / 264 tests. Real provider timings, failure-path runtime screenshots, and before/after evidence remain pending. |
| 35, 42 | Needs Manual Input | Complete schema export and system opening-stock evidence have not been generated in this package. |
| 53 | Needs Manual Input | Physical inventory documents are missing; see `GAPS_AND_LIMITATIONS.md`. |
| 74–75 | Code Updated | `07_system_verification.md`; implementation is locally committed as `540535f` (`Secure public tracking references and redact PII`). New API-created references use `crypto.randomBytes(12)` and public tracking no longer returns customer names/addresses. Existing sequential references are preserved and runtime/deployment verification remains outstanding. |
| 90, 122 | Code Updated | `07_system_verification.md`; forecasts and reorder quantities remain unavailable below three positive sales months, while current low-stock assessment and aggregate count are evaluated independently of forecast eligibility. Locally committed as `d75aa69`; focused tests and backend build passed. No authentic client data or deployment behavior is claimed. |
| 91 | Code Updated | `07_system_verification.md`; current on-hand stock/restock status is returned and displayed beside outbound movement speed. Locally committed as `f36f9eb` with focused backend/frontend tests and builds. Historical stockout periods are not reconstructed or adjusted, and no client-authentic data screenshot was captured. |
| 29, 136, 139, 141, 143, 146 | Needs Manual Input | Supplied functional test records and PT-001–PT-019 raw measurements/conditions are unavailable. Login plus three authenticated local UI crops are documented in `MANUAL_SCREENSHOT_CHECKLIST.md`; they prove only frontend labels/disclosure and are not client-data or deployment evidence. Analytics/AI and full authentic-data report screenshots remain pending. |
| All above: commit mapping | Needs Manual Input | Simulated-order exclusion: `a8ae9fc1d859b9692ad9466e8f0a99a39c3bcccc`; tracking privacy/reference slice: `540535f`; reference-price procurement labels/disclosures: `5ff224b`; configured AI model identifier in API/UI: `0f6477f`; current stock movement context: `f36f9eb`; insufficient-history/low-stock policy: `d75aa69`. Other implementation and evidence rows remain incomplete; no push was performed. |

## Verified implementation slice

- Explicit simulated-order metadata is represented in the backend order model and SQL schema/migration.
- Forecasting, backtesting, delivered sales analytics, monthly sales, report summaries, Dashboard aggregates, and daily sales query paths include explicit simulated-data exclusion.
- Focused backend tests passed: 6 files / 56 tests; backend full suite passed after the final exclusion edits (44 files / 254 tests); backend build passed.
- Frontend tests passed (13 files / 39 tests) and production build succeeded; Vite reported a chunk-size warning.

This is a partial evidence index. See `GAPS_AND_LIMITATIONS.md` before using any numbers or screenshots in the manuscript.