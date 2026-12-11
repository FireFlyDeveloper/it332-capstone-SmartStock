# Manual screenshot checklist

## Captured automatically

- `screenshots/01_login.png` — local preview login page at `http://127.0.0.1:4178/login`; no credentials were entered.
- `screenshots/01_login_automated_checkout.png` — current checked-out frontend at `http://127.0.0.1:5173/login`, captured at 1280×900 with Chromium browser automation; no credentials were entered and no console errors were observed.
- `screenshots/02_inventory_reference_labels.png` — authenticated local checkout UI, cropped to the Inventory table header; shows `Reference Cost` and `Reference Selling Price`, with no product rows or values.
- `screenshots/03_reports_reference_estimate_title.png` — Reports card title `Inventory Value Estimate` only; no amount or report rows.
- `screenshots/04_reports_disclaimer.png` — complete reference-price disclaimer, cropped without monetary values or business rows.
- `screenshots/02_forecast_vs_actual_chart.png` — workbook-exported chart for the simulated 3-Month Historical Sales Dataset; this is calculation evidence, not an authenticated app screenshot or client-authentic result.

## Capture provenance and limits

The Inventory and Reports crops were captured from the checked-out frontend at `http://127.0.0.1:5173` using the origin-scoped local QA login from the approved vault. The login and `/auth/me` requests and the read-only `/products` request through Vite returned HTTP 200. Inventory and Reports rendered without captured browser console errors.

Vite proxied API requests to `127.0.0.1:3003`. Docker inspection identified the backend as part of the `it332-capstone-smartstock-candidate` Compose project, built from `/root/tmp/smartstock-candidate-rebuild-0ce5844143`, with a separate `smartstock-candidate-postgres-data` database volume. Its source/build identity is not verified against this checkout, and the workbook-to-client provenance is unresolved. These crops prove only the current frontend's labels/disclosure, not authentic client figures, report calculations, deployment state, or candidate-backend parity.

The full numeric Reports view and client-derived exports were not saved because the candidate figures' provenance is unverified. The page distinguishes the listed-price `Inventory Value Estimate` from its separate annual section of recorded receipt acquisition costs; do not relabel recorded spend as an estimate. The crops intentionally omit all amounts and rows.

## Still pending

1. A full annual report screenshot and sample export based on verified authentic client data. Do not generate a client-derived export until the source file and database mapping are verified.
2. An Analytics screenshot tied to a genuine authorized provider execution. Analytics automatically requests an AI summary; do not trigger or present a Hermes-compatible response as DeepSeek evidence. The configured-model label alone is not provider proof.
3. A Daily Sales screenshot covering the requested date basis and relevant empty/error state, if needed for the manuscript.
4. A tracking screenshot only with a specifically approved QA reference; none was supplied, so no reference was guessed or requested.
5. Full report/UI verification against an API build proven to match this checkout and an approved sanitized QA dataset.
6. `screenshots/07_movement_availability.png` — route `http://127.0.0.1:5173/analytics`; after confirming the API build matches this checkout and using an approved sanitized QA dataset, capture the Movement by Product table with outbound units, current stock/restock point, availability badge, and movement-speed label visible. Do not substitute candidate or unverified client rows.
7. `screenshots/02_updated_demand_forecasting.png` — route `http://127.0.0.1:5173/analytics`; capture the live forecast section only after the backend build and data source are verified against this checkout and an approved dataset is available. `screenshots/02_forecast_vs_actual_chart.png` is an exported workbook chart for the 3-Month Historical Sales Dataset, not an authenticated app screenshot or client-authentic evidence. Neither authenticated application capture nor client-data forecast image was captured; do not substitute synthetic unit-test fixtures or the unverified candidate backend as client evidence.

For any later capture, verify the final route and wait for SPA hydration. Inspect for credentials, PII, confidential records, and unverified values before saving. Store screenshots under this directory and label candidate-only UI evidence separately from client data and deployment evidence.

8. `screenshots/05_ai_fallback_error_state.png` — route `http://127.0.0.1:5173/analytics` on the local checkout. Use an approved local QA account and an isolated disposable test setup whose non-AI Analytics endpoints return sanitized fixtures while `/analytics/insights` is deliberately configured to return HTTP 502 or a schema-invalid response. Reload, wait for the request to settle, and capture the visible SmartStock Insights `role="alert"` message after loading ends. This is controlled local failure-path evidence only—not a DeepSeek execution or provider-timing measurement. If the isolated test setup or approved account is unavailable, do not substitute the candidate database or production data.
9. `screenshots/05_ai_insights_before.png` and `screenshots/05_ai_insights_after.png` — same `/analytics` route and same isolated disposable test dataset. Capture the baseline, change one synthetic stock or sales record through the application’s transaction-safe path, click **Refresh summary**, wait for completion, and capture the refreshed state. Revert the test mutation through the corresponding transaction-safe path and verify the baseline is restored. Keep any mock provider response explicitly labeled synthetic; this does not satisfy client-data or genuine-provider evidence. Do not mutate candidate, production, or client records.
10. `screenshots/04_deepseek_model_config.png` — no verified deployment-console or deployed-configuration route is available in this workspace. After the authorized deployment source is identified, capture only the deployed commit and model identifier with credentials and unrelated environment values excluded. Do not use the local source default as proof of deployed configuration; retain this screenshot as pending until that source is verified.
