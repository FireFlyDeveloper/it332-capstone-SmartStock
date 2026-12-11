# 3-Month Historical Sales Dataset — Audit

**Recorded:** 2026-12-11

**Dataset:** 3-Month Historical Sales Dataset

**Coverage:** 2026-07-01 through 2026-09-30 (three complete calendar months)

## Dataset totals

| Measure | Result |
|---|---:|
| Dataset | 3-Month Historical Sales Dataset |
| Exact start date | 2026-07-01 |
| Exact end date | 2026-09-30 |
| Total records | 5,787 |
| Distinct products | 249 |
| Total calendar months | 3 |
| Sunday records | 0 |

Every generated date is Monday–Saturday. Every row has durable simulated provenance, and quantities remain in the source quantity scale because the supplied workbook did not identify physical units.

## Source and provenance

The requested repository path `reference-docs/glassram_14day_sample.xlsm` is absent. The generation used the user-supplied attachment `GLASSRAM_20SALES_20ORDER.xlsm` read-only as a product, pricing, and volume reference (SHA-256 `c4bd01747806c7bb033ef082ae0051fa03fd45c6feff5cf94a775da92872c94c`). Its origin and the authenticity of its source rows were not independently verified. The attachment contains an October 2026 sample; those October rows are excluded from the 3-Month Historical Sales Dataset.

The July–September records are deterministic simulated observations, not observed client transactions. The source workbook has no SKU or physical-unit field; no customer, contact, address, order ID, or payment information was copied into the generated dataset. Three source products lacked a price-list match, and fractional-quantity source lines were not used for the whole-number generated quantities.

The generator is `scripts/build_glassram_simulated_history.py`, using seed `20261211`. It creates records only for Monday–Saturday and keeps the provenance marker on every generated row. This provides a reproducible scenario for demonstrating the SES formulas; it does not establish real historical sales, stock, procurement costs, or client performance.

## Local database seed and readback

The dataset was loaded into the separate `smartstock_evidence` schema in the local PostgreSQL database `smartstock`, under batch key `glassram-3m-202607-202609-seed20261211-v1`. This schema is isolated from application orders, order items, inventory, deliveries, stock movements, and users. It contains exactly the dataset totals above; it does not blend older application or legacy/demo records into the dataset.

The importer was rehearsed in a transaction that was rolled back before the seed. A restricted, validated database backup was created before the write. Post-commit database readback returned 5,787 records, 249 products, the exact date range, zero Sundays, and all rows marked synthetic. Public application-table aggregates remained unchanged: products 120, orders 121, order items 0, deliveries 105, stock movements 457, and total on-hand stock 29,503.

Source workbook SHA-256: `c4bd01747806c7bb033ef082ae0051fa03fd45c6feff5cf94a775da92872c94c`
Dataset content SHA-256: `1f347400b52568d7d2737ffd4ff1e851e6ab1f1baf02582726e3f5c4db67460a`

## Deliverables and limits

- Dataset workbook: `manuscript-evidence/01_glassram_historical_sales.xlsx`.
- SES workbook: `manuscript-evidence/02_SES_Forecasting_Evaluation.xlsx`.
- Dataset table is separate from application analytics; the SmartStock Insights application path does not read this staging schema unless explicitly changed.
- The filename `01_authentic_dataset_audit.md` is retained as requested, but this audit does not assert that simulated records are authentic client history.
- Physical inventory sheets, verified original-client provenance, approved SKU/unit mappings, and independent client acceptance records were not supplied.
