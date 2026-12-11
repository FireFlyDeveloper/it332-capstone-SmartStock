-- Isolated evidence staging for the 3-Month Historical Sales Dataset.
-- Rows are analytic observations only; this schema does not create orders,
-- order_items, inventory movements, stock changes, or client-authentication claims.
CREATE SCHEMA IF NOT EXISTS smartstock_evidence;

CREATE TABLE IF NOT EXISTS smartstock_evidence.dataset_batches (
  dataset_key VARCHAR(120) PRIMARY KEY,
  dataset_name TEXT NOT NULL CHECK (dataset_name = '3-Month Historical Sales Dataset'),
  coverage_start DATE NOT NULL,
  coverage_end DATE NOT NULL,
  calendar_months SMALLINT NOT NULL CHECK (calendar_months = 3),
  record_count INTEGER NOT NULL CHECK (record_count > 0),
  distinct_product_count INTEGER NOT NULL CHECK (distinct_product_count > 0),
  source_workbook_sha256 CHAR(64) NOT NULL CHECK (source_workbook_sha256 ~ '^[0-9a-f]{64}$'),
  content_sha256 CHAR(64) NOT NULL CHECK (content_sha256 ~ '^[0-9a-f]{64}$'),
  generation_seed INTEGER NOT NULL,
  provenance_status TEXT NOT NULL CHECK (provenance_status = 'simulated_from_unverified_workbook_sample'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (coverage_start = DATE '2026-07-01' AND coverage_end = DATE '2026-09-30')
);

CREATE TABLE IF NOT EXISTS smartstock_evidence.sales_product_days (
  dataset_key VARCHAR(120) NOT NULL REFERENCES smartstock_evidence.dataset_batches(dataset_key) ON DELETE RESTRICT,
  source_row_number INTEGER NOT NULL CHECK (source_row_number >= 4),
  record_date DATE NOT NULL CHECK (record_date BETWEEN DATE '2026-07-01' AND DATE '2026-09-30'),
  period_label TEXT NOT NULL CHECK (period_label = 'Simulated backfill'),
  product_name TEXT NOT NULL CHECK (BTRIM(product_name) <> ''),
  source_sku TEXT,
  source_unit_label TEXT NOT NULL,
  quantity NUMERIC(18,4) NOT NULL CHECK (quantity >= 0),
  unit_classification TEXT NOT NULL,
  sampled_unit_price NUMERIC(18,4) CHECK (sampled_unit_price IS NULL OR sampled_unit_price >= 0),
  reference_list_price NUMERIC(18,4) CHECK (reference_list_price IS NULL OR reference_list_price >= 0),
  source_line_count INTEGER NOT NULL CHECK (source_line_count = 0),
  data_provenance TEXT NOT NULL CHECK (data_provenance LIKE 'SIMULATED%'),
  is_synthetic BOOLEAN NOT NULL CHECK (is_synthetic IS TRUE),
  source_provenance_status TEXT NOT NULL CHECK (source_provenance_status = 'simulated_from_unverified_workbook_sample'),
  PRIMARY KEY (dataset_key, source_row_number),
  CHECK (EXTRACT(DOW FROM record_date) <> 0)
);

CREATE INDEX IF NOT EXISTS idx_smartstock_evidence_sales_product_days_date_product
  ON smartstock_evidence.sales_product_days (dataset_key, record_date, product_name);
