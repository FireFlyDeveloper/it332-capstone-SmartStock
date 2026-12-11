# Provider execution unavailable; local fallback bundle captured

The local `.env` has no `DEEPSEEK_API_KEY`; the current application also has no `HERMES_API_KEY` or `HERMES_API_BASE_URL`. Its configured model string defaults to `smartstockanalytics`, which does not establish DeepSeek provider identity. No external request was sent.

The exact source payload builder was initialized against the local PostgreSQL database and run five times. It produced the bounded aggregate payload in `payload_input.json`. The payload's order-summary and forecast figures were compared with the corresponding aggregate service outputs; all four values used in the local narrative matched. The actual database records have not been independently reconciled to authenticated Glassram transactions. The separate 3-Month Historical Sales Dataset is in `smartstock_evidence`; the application Insights builder does not read that schema.

`api_response.json` contains a deterministic, schema-validated local fallback content object grounded in the captured local payload. It is not a DeepSeek response, provider response, or live HTTP response. The application route itself remains configured to return an error when Hermes settings are missing; this evidence-only fallback does not change runtime route behavior.

`system_prompt.txt` and `user_prompt.txt` were generated from the current source prompt and exact local payload. `reconciliation_table.md` reconciles every numeric claim in the fallback summary against both the payload and corresponding dashboard aggregate service result. Procurement amounts were not repeated in the narrative; the bundle distinguishes recorded priced-receipt cost from estimated inventory values based on listed selling prices.

`05_ai_resilience_and_benchmarks.md` records five missing-configuration service timings and five local payload-builder/schema-validation timings. These are in-process measurements only; they do not satisfy or imply provider response-time evidence. Client/source authenticity, authenticated visual dashboard comparison, genuine DeepSeek execution, provider failure/retry behavior, and a live AI UI screenshot remain unverified.
