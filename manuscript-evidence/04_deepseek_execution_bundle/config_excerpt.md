# AI configuration and provenance excerpt

**Status:** Source-level configuration evidence only. No deployed runtime configuration or provider identity was inspected, and no DeepSeek request was executed.

## Effective configuration contract in source

- Backend reads `HERMES_API_KEY`, `HERMES_API_BASE_URL`, and `HERMES_MODEL` in `backend/src/ai/config.ts`.
- `HERMES_MODEL` defaults to `smartstockanalytics` when unset. `HERMES_API_BASE_URL` has no source-code default; the backend requires it to be configured.
- API keys are not reproduced here. No `.env` values or runtime environment were read for this excerpt.
- The client sends an OpenAI-compatible `POST` to the configured base URL’s `chat/completions` endpoint, with the configured model, JSON-schema response format, temperature `0.2`, tools disabled, and a 120-second timeout (`backend/src/ai/hermes.ts`).
- Successful insight responses now return the exact configured model identifier used for the request and the UI labels it **Configured model** (`backend/src/ai/insights.ts`, `frontend/src/pages/Analytics.tsx`; local commit `0f6477f`). This identifies the configured model string only; it does not authenticate the provider or prove that the model is DeepSeek.
- The existing `source: "hermes"` field is a code-level marker, not independently verified provider provenance.

## What this does not establish

The actual process environment, endpoint host, deployed commit, authenticated provider, effective model in deployment, and a successful DeepSeek response are unverified. `smartstockanalytics` is the source default, not evidence of DeepSeek. No credentials are included.