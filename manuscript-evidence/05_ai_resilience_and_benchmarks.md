# Local AI resilience and timing run

- Timestamp: 2026-12-11T03:02:33.516Z
- Provider: no external provider call; DeepSeek and Hermes credentials/base URL were absent.
- HTTP request: none for the local in-process runs; HTTP status is not applicable.
- These timings are not provider response times and cannot establish the 40-second provider criterion.

## Missing-configuration service attempts

| Attempt | Result | Duration (ms) | HTTP status |
|---:|---|---:|---|
| 1 | Hermes AI is not configured. Check the backend AI settings. | 0.29 | not applicable: in-process service call; no HTTP/provider request |
| 2 | Hermes AI is not configured. Check the backend AI settings. | 0.08 | not applicable: in-process service call; no HTTP/provider request |
| 3 | Hermes AI is not configured. Check the backend AI settings. | 0.05 | not applicable: in-process service call; no HTTP/provider request |
| 4 | Hermes AI is not configured. Check the backend AI settings. | 0.04 | not applicable: in-process service call; no HTTP/provider request |
| 5 | Hermes AI is not configured. Check the backend AI settings. | 0.05 | not applicable: in-process service call; no HTTP/provider request |

## Local payload-builder + schema-validation fallback passes

| Attempt | Result | Duration (ms) | HTTP status |
|---:|---|---:|---|
| 1 | Schema validated | 577.74 | not applicable: in-process |
| 2 | Schema validated | 427.77 | not applicable: in-process |
| 3 | Schema validated | 323.44 | not applicable: in-process |
| 4 | Schema validated | 242.84 | not applicable: in-process |
| 5 | Schema validated | 256.75 | not applicable: in-process |

The missing-configuration attempts fail before payload construction; the separate fallback passes build the exact local aggregate payload, generate a deterministic response from those aggregates, and validate it. Source inspection confirms the live route is admin-protected `GET /analytics/insights`; its missing-configuration service error is mapped to HTTP 502, and the app has no built-in local response fallback. Authentication failed for the saved local login, so the route and UI error state were not exercised in-browser. No provider failure was simulated and no provider request was made. The ten timings above are in-process measurements, not HTTP/provider response times.
