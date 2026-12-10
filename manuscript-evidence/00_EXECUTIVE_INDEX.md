# SmartStock Dean-comment evidence index

Status meanings: **Complete** = acceptance evidence verified; **Code Updated** = an implementation slice was changed and tested, but required manuscript/client evidence is still incomplete; **Needs Manual Input** = missing external records, authorized provider execution, or test conditions prevent completion. No item is marked Complete solely from repository prose.

| Dean comment(s) | Status | Evidence / remaining requirement |
|---|---|---|
| 93–96 | Code Updated | `01_authentic_dataset_audit.md`; simulated-order provenance and exclusion are committed as `a8ae9fc1d859b9692ad9466e8f0a99a39c3bcccc`. Original Glassram workbook and legacy provenance reconciliation are still needed. |
| 105–109, 111–120 | Needs Manual Input | `GAPS_AND_LIMITATIONS.md`; authentic source, client product selection, alpha-selection/test periods and actual workbook calculations are unavailable. |
| 82–85, 130 | Code Updated | `03_procurement_spending_audit.md`; reference-price labels, the exact inventory-valuation disclaimer, PDF/CSV/XLSX export disclosures, and AI prompt framing are implemented and locally tested in `5ff224b`. Authentic client computation, sample exports/screenshots, and manuscript-level resolution of the annual recorded-cost vs. reference-price wording remain pending. |
| 126–130, 135 | Needs Manual Input | `04_deepseek_execution_bundle/` contains source-level config/prompt excerpts and explicit `not_captured` status records; no authentic payload or genuine DeepSeek response is claimed. The successful-response UI now labels the configured model string (`0f6477f`), but that is not provider proof. Verify original Glassram provenance and deployed provider configuration, then capture an authorized live response and reconcile its numbers. |
| 131–134 | Needs Manual Input | `05_ai_resilience_and_benchmarks.md` and `06_testing_evidence.md` record verified mocked/unit behavior and local builds; the backend full suite passed 48 files / 264 tests. Real provider timings, failure-path runtime screenshots, and before/after evidence remain pending. |
| 35, 42 | Needs Manual Input | Complete schema export and system opening-stock evidence have not been generated in this package. |
| 53 | Needs Manual Input | Physical inventory documents are missing; see `GAPS_AND_LIMITATIONS.md`. |
| 74–75 | Code Updated | `07_system_verification.md`; implementation is locally committed as `540535f` (`Secure public tracking references and redact PII`). New API-created references use `crypto.randomBytes(12)` and public tracking no longer returns customer names/addresses. Existing sequential references are preserved and runtime/deployment verification remains outstanding. |
| 90, 91, 122 | Needs Manual Input | Insufficient-history, movement/stockout interpretation, and low-stock-without-forecast behavior need documented verification. |
| 29, 136, 139, 141, 143, 146 | Needs Manual Input | Supplied functional case records and PT-001–PT-019 raw measurements/conditions are unavailable. Only the local login screen was captured; protected application screenshots remain pending in `MANUAL_SCREENSHOT_CHECKLIST.md`. |
| All above: commit mapping | Needs Manual Input | Simulated-order exclusion: `a8ae9fc1d859b9692ad9466e8f0a99a39c3bcccc`; tracking privacy/reference slice: `540535f`; reference-price procurement labels/disclosures: `5ff224b`; configured AI model identifier in API/UI: `0f6477f`. Other implementation and evidence rows remain incomplete; no push was performed. |

## Verified implementation slice

- Explicit simulated-order metadata is represented in the backend order model and SQL schema/migration.
- Forecasting, backtesting, delivered sales analytics, monthly sales, report summaries, Dashboard aggregates, and daily sales query paths include explicit simulated-data exclusion.
- Focused backend tests passed: 6 files / 56 tests; backend full suite passed after the final exclusion edits (44 files / 254 tests); backend build passed.
- Frontend tests passed (13 files / 39 tests) and production build succeeded; Vite reported a chunk-size warning.

This is a partial evidence index. See `GAPS_AND_LIMITATIONS.md` before using any numbers or screenshots in the manuscript.