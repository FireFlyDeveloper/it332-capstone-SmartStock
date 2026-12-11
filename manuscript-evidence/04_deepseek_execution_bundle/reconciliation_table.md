# Local fallback reconciliation

The JSON response is a deterministic local fallback validated with the application response validator. It is not a provider/API response. The local database has not been independently reconciled to authenticated client transactions. The compared dashboard figures below are the application’s corresponding aggregate service outputs; authenticated visual dashboard rendering was unavailable.

| AI-response numeric claim | Response text | Payload figure | Dashboard aggregate | Match |
|---|---:|---:|---:|---|
| Order records | 121 | 121 | 121 | Yes |
| Gross order-value units | 3,081,505 | 3081505 | 3081505 | Yes |
| Products with estimate | 0 | 0 | 0 | Yes |
| Total products | 120 | 120 | 120 | Yes |

No procurement amount is stated in the fallback narrative. The payload separates recorded costs for priced receipts from unpriced receipts. Inventory values based on listed selling prices are estimates, not procurement values.
