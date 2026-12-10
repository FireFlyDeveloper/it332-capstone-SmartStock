# AI resilience and benchmark evidence

## Verified in source and tests

- The AI payload is constructed from bounded aggregate DTOs; tests assert it omits customer names, contact/address data, order references, and internal product identifiers.
- The model request uses an OpenAI-compatible JSON-schema response format, temperature `0.2`, no tools, and a 120-second timeout (`backend/src/ai/hermes.ts`).
- Invalid/malformed provider content fails validation and propagates an error rather than synthesizing fallback prose (`backend/src/ai/hermes.ts`, `backend/src/ai/technicalQaFailurePaths.test.ts`, `backend/src/ai/ai.test.ts`).
- The UI and API now expose the configured model identifier after a successful response (`0f6477f`). That identifier does not prove provider identity.
- On December 10, 2026, current full-suite validation passed: backend `npm test` — **48 test files, 266 tests**; frontend `npm test` — **17 test files, 45 tests**. Both use local source/tests and fixtures; they are not live-provider measurements. The earlier AI-focused backend invocation also ran the complete backend suite at the then-current revision.
- Backend `npm run build` passed. Frontend `npm run build` passed; Vite emitted the existing advisory that the minified JavaScript chunk is over 500 kB.

## Not measured / not claimed

No live DeepSeek/API request was made. There are no measured provider latency, throughput, concurrency, availability, retry, or error-rate results. The successful test suite verifies code paths and mocked behavior only. No benchmark timings were recorded, and no fallback screenshot or live provider-failure screenshot was captured. Client hardware, deployment configuration, and test conditions are unavailable; see `GAPS_AND_LIMITATIONS.md`.
