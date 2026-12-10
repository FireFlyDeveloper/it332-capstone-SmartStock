# Testing evidence

Recorded on December 10, 2026, against the current working tree in `/root/tmp/it332-capstone-SmartStock`.

| Check | Command | Result | Scope / limitation |
|---|---|---|---|
| Backend full suite | `npm test` from `backend/` | **Passed: 48 test files, 266 tests** | Includes SES, simulated-order, AI, report, and mocked PostgreSQL-query tests. `src/ai/ai.test.ts` checks that identical aggregate data reuses a cached response and that changing stock in the in-memory fixture triggers a fresh mocked provider request when Refresh is invoked; this is not live client-data or provider evidence. No live PostgreSQL parity run or real DeepSeek request was made. |
| Frontend full suite | `npm test` from `frontend/` | **Passed: 17 test files, 48 tests** | Includes the forecast comparison chart/modal integration committed locally as `d6710d6`, the AI confidence-badge regression, and the AI error-alert source-contract check; the suite does not prove a live API or deployed runtime. |
| Analytics AI display/date-refresh contract | `npm exec -- vitest run src/pages/remainingAnalyticsInformationArchitecture.test.ts` from `frontend/` | **Passed: 1 file, 8 tests** | Source-contract assertions keep the configured-model label, omit the “How sure” badge, check the 500 ms date-bound debounce/cleanup wiring, and assert the AI error is rendered with `role="alert"`; not a runtime effect/browser/live-provider test. |
| Focused SES/report tests | `npm exec -- vitest run src/analytics/analytics.test.ts src/db/postgresStore.demandForecast.test.ts src/reports/reports.test.ts` from `backend/` | **Passed** | Covers SES recurrence/backtest, mocked SQL shape and report forecast output. Mocked SQL assertions are not live database execution. |
| Focused forecast-quantity/chart tests | `npm exec -- vitest run src/utils/forecastQuantity.test.ts src/components/DemandForecastEvidence.test.tsx` from `frontend/` | **Passed: 2 files, 8 tests** | Covers discrete-unit rounding (including sheets), continuous-unit precision, chart data, target-month labeling, accessible loading markup, and the forecast comparison presentation. The chart/modal page integration is committed locally as `d6710d6`; no browser/provider runtime is claimed. |
| Backend TypeScript build | `npm run build` from `backend/` | **Passed** | Source compilation only. |
| Frontend production build | `npm run build` from `frontend/` | **Passed** | Vite emitted the existing advisory that a minified JavaScript chunk exceeds 500 kB. Build does not prove deployment identity or browser runtime behavior. |
| Diff whitespace check | `git diff --check` and `git diff --cached --check` | **Passed** | Repository changes were reviewed; unrelated working-tree changes remain unstaged. |

The SES and chart implementation commits are `b2c1a3b` and `d6710d6`; no push was performed. The original Glassram workbook, verified source-to-database mapping, client acceptance records, PT-001–PT-019 measurements, genuine DeepSeek execution, deployed-runtime identity, and authentic-data evaluation workbook remain unavailable. Synthetic/unit-test fixtures are code verification only and are not client evidence.
