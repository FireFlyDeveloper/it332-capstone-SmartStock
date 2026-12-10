# Testing evidence

Recorded on December 10, 2026, against the working tree in `/root/tmp/it332-capstone-SmartStock`.

| Check | Command | Result | Scope / limitation |
|---|---|---|---|
| Backend tests | `npm test -- --run src/ai/ai.test.ts src/ai/technicalQaFailurePaths.test.ts` (from `backend/`) | Passed: 48 test files, 264 tests | The package script runs `vitest run src`; this invocation completed the full backend source suite. Mocked/unit tests do not prove deployed behavior or a live DeepSeek call. |
| Backend TypeScript build | `npm run build` (from `backend/`) | Passed | Source compilation only. |
| Frontend production build | `npm run build` (from `frontend/`) | Passed | Vite emitted a >500 kB minified chunk advisory. Build does not prove deployment identity or browser behavior. |
| Focused AI request checks | Included in full backend suite | Passed | Verifies payload/prompt constraints, configured model transport, response validation, and fail-closed malformed response behavior. No real provider request was made. |

The client-provided 40 functional-test records, PT-001–PT-019 measurements and conditions, genuine source-data SES evaluation workbook, real provider timings, deployed-runtime identity, and browser screenshots remain unavailable. No client business numbers or provider responses are fabricated in this evidence package.