# Local AI execution configuration excerpt

- Requested provider: DeepSeek (not configured; no request was made).
- Application integration: Hermes-compatible JSON-schema client.
- Model identifier in current local config: `smartstockanalytics`.
- Hermes API key present: no.
- Hermes API base URL present: no.
- `DEEPSEEK_API_KEY` in the selected repository `.env`: absent.
- Request settings in source: temperature 0.2; strict JSON schema; no tools; 120,000 ms timeout.
- Top-level payload fields: sales, purchases, movement, inventory, forecast, monthlySales, annualMaterials, orderRankings, policyPerformance.
- Payload excludes customer names/contact/address, order references, internal product IDs, and authentication secrets; payload is bounded aggregate data plus limited product labels.
- `api_response.json` is the local deterministic fallback content, validated against the application response schema. It is not a DeepSeek response or the live endpoint response.
- Live Insights behavior with missing Hermes configuration remains an error (HTTP 502 after the authenticated route is reached); no automatic application fallback exists in this checkout.
