# AI resilience and benchmark evidence

## Verified in source and tests

- The AI payload is constructed from bounded aggregate DTOs; tests assert it omits customer names, contact/address data, order references, internal product identifiers, and synthetic email/password/session/API-token canaries. The safe forecast aggregate reports total withheld estimates separately from insufficient-history and required-unit-classification counts; prompt rules state that these reasons may overlap and unavailable estimates are not zero demand. The AI system prompt also distinguishes priced receipt costs from reference-selling-price inventory estimates (`55dce33`, `67660b7`, `6f93a93`). These are source/test results, not a captured client payload.
- The model request uses an OpenAI-compatible JSON-schema response format, temperature `0.2`, no tools, and a 120-second timeout (`backend/src/ai/hermes.ts`).
- Invalid/malformed provider content fails validation and propagates an error rather than synthesizing fallback prose (`backend/src/ai/hermes.ts`, `backend/src/ai/technicalQaFailurePaths.test.ts`, `backend/src/ai/ai.test.ts`).
- The UI and API now expose the configured model identifier after a successful response (`0f6477f`). That identifier does not prove provider identity.
- The Analytics insights service builds a fresh aggregate payload before consulting its data-aware cache: identical payloads reuse a response; changed payloads regenerate. `backend/src/ai/ai.test.ts` exercises this by changing stock in the in-memory fixture and verifying the mocked provider is called again. This proves changed-data regeneration when Refresh is invoked; the UI does not poll or automatically detect database writes, so a user refresh is required after record changes.
- The Analytics panel omits the response confidence field (“How sure”) while retaining it in the API schema for compatibility; date-bound changes automatically refresh insights after a 500 ms debounce, while threshold-only changes remain stale for manual refresh. Request IDs prevent stale responses from replacing current criteria; source-contract tests cover the display, debounce, and accessible error-state wiring.
- On December 10, 2026, full-suite validation passed in the current working tree: backend `npm test` — **49 test files, 273 tests**; frontend `npm test` — **17 test files, 51 tests**. The run included other uncommitted working-tree edits and is not commit-isolated. Both use local source/tests and fixtures; they are not live-provider measurements. No genuine DeepSeek request or provider timing is established.
- Backend `npm run build` passed. Frontend `npm run build` passed; Vite emitted the existing advisory that the minified JavaScript chunk is over 500 kB.

## Synthetic in-process application performance (not AI-provider timing)

On December 10, 2026, `npm exec -- vitest run src/analytics/technicalQa.performance.test.ts --reporter=verbose` passed using 10 synthetic fixture products, 12 months of generated orders, 5 warmups, and 40 measured repetitions per operation. These are in-process Hono/in-memory measurements; no external network, PostgreSQL, or AI provider was involved.

| Operation | Min (ms) | Mean (ms) | p95 (ms) | Max (ms) |
|---|---:|---:|---:|---:|
| `GET /analytics/orders/summary` | 1.278 | 2.194 | 4.071 | 5.976 |
| `GET /analytics/demand-forecast/page` | 1.259 | 1.409 | 1.783 | 2.271 |
| `GET /analytics/demand-forecast/backtest` | 1.629 | 3.684 | 3.526 | 63.652 |
| `buildDemandForecast` synthetic query | 0.640 | 0.839 | 1.457 | 1.585 |

The backtest mean exceeds its p95 because the sample includes a high maximum; the test asserts no latency threshold. These synthetic results do not represent client-data/database performance or AI-provider response times.

## Not measured / not claimed

No live DeepSeek/API request was made. There are no measured provider latency, throughput, concurrency, availability, retry, or error-rate results. The 40-second provider-response criterion cannot be assessed from these in-process tests. The successful test suite verifies code paths and mocked behavior only. No fallback screenshot or live provider-failure screenshot was captured. Client hardware, deployment configuration, and test conditions are unavailable; see `GAPS_AND_LIMITATIONS.md`.
