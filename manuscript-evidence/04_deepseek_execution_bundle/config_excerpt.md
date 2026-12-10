# AI configuration and provenance excerpt

**Status:** Source contract plus read-only local candidate runtime configuration only. The deployed runtime/provider identity is not verified, and no DeepSeek request was executed.

## Source configuration and request contract

- Backend reads `HERMES_API_KEY`, `HERMES_API_BASE_URL`, and `HERMES_MODEL` in `backend/src/ai/config.ts`.
- `HERMES_MODEL` defaults to `smartstockanalytics` when unset. `HERMES_API_BASE_URL` has no source-code default; the backend requires it to be configured.
- API keys are not reproduced here. No `.env` file was read.
- The client sends an OpenAI-compatible `POST` to the configured base URL’s `chat/completions` endpoint, with the configured model, JSON-schema response format, temperature `0.2`, tools disabled, and a 120-second timeout (`backend/src/ai/hermes.ts`).
- Successful insight responses return the exact configured model identifier used for the request and the UI labels it **Configured model** (`backend/src/ai/insights.ts`, `frontend/src/pages/Analytics.tsx`; local commit `0f6477f`). This identifies the configured model string only; it does not authenticate the provider or prove that the model is DeepSeek.
- The existing `source: "hermes"` field is a code-level marker, not independently verified provider provenance.

## Running local candidate observation (read-only; December 10, 2026)

- Target: backend service in Compose project `it332-capstone-smartstock-candidate`; its source/build correspondence to this checkout is unverified.
- `HERMES_MODEL=smartstockanalytics`; `HERMES_API_BASE_URL=http://172.29.0.1/v1`; `HERMES_API_KEY` was present (value neither displayed nor recorded).
- No inference request was made: the configured alias, key-presence flag, and private gateway address do not establish the upstream provider or authorize sending unverified client data.

## What this does not establish

The candidate container's image/source correspondence to this checkout is unverified. The deployed commit, production environment, authenticated upstream provider, and successful DeepSeek response remain unverified. `smartstockanalytics` is only a configured alias; it is not evidence of DeepSeek. No credentials are included.