# Manual screenshot checklist

## Captured automatically

- `screenshots/01_login.png` — local production-preview login page at `http://127.0.0.1:4178/login`. The browser reported HTTP 200 for the page, route `/login`, and no captured JavaScript console errors. The image contains only the sign-in form; no credentials were entered.

## Protected routes not captured

Automated authenticated captures were not performed. The saved local QA login is scoped to `http://127.0.0.1:5173`, while this production-preview build ran at `http://127.0.0.1:4178`; the saved entry was not used across that origin mismatch. The other saved login is scoped to the public Vercel origin and was not used against this local build. No authenticated local API/backend pairing was verified. Do not treat these screenshots as live deployment evidence.

When an authorized local QA login is provisioned for the exact candidate origin and the intended API is verified, capture these read-only views using a sanitized QA dataset (no customer PII):

1. `http://127.0.0.1:4178/analytics` — sign in through the approved vault for that exact origin; verify the Analytics page, configured-model label, forecast/SES method and data caveats. The page automatically requests an AI summary, so do not trigger this on a live provider without explicit cost/data authorization. Record only normalized request paths/statuses and console-error counts; do not save customer/order rows in screenshots.
2. `http://127.0.0.1:4178/inventory` — capture visible reference-selling-price labels/disclaimer and inventory state only with approved sanitized data.
3. `http://127.0.0.1:4178/reports` — capture report disclosures/export options only with approved sanitized data; do not create client-derived exports until source provenance is verified.
4. `http://127.0.0.1:4178/daily-sales` — capture the sales-date basis and empty/error state as relevant; do not infer authenticity from a non-simulated flag.
5. `/tracking/:referenceNumber` — use only a specifically approved QA tracking reference; no valid test reference was supplied, so no reference was guessed or requested.

For each capture, verify the final route, wait for SPA data hydration, inspect for secrets/PII before saving, and store PNGs under this directory with section-prefixed filenames. If a route redirects to login or the intended API cannot be verified, leave its capture pending rather than using another environment's credentials or data.
