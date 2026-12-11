#!/usr/bin/env python3
"""Seed the 3-Month Historical Sales Dataset into an isolated local schema.

This importer never creates or changes public orders, order items, inventory,
deliveries, stock movements, or users. Synthetic provenance is mandatory.
"""
from __future__ import annotations

import argparse
import csv
import hashlib
import json
import os
import re
import subprocess
import tempfile
from datetime import date, datetime
from decimal import Decimal
from pathlib import Path
from urllib.parse import parse_qs, unquote, urlsplit

from openpyxl import load_workbook

ROOT = Path(__file__).resolve().parents[1]
SCRATCH = Path(os.environ.get("TMPDIR", "/root/.hermes/profiles/codie/cache/scratch"))
DATASET_KEY = "glassram-3m-202607-202609-seed20261211-v1"
DATASET_NAME = "3-Month Historical Sales Dataset"
PROVENANCE = "simulated_from_unverified_workbook_sample"
EXPECTED_ROWS = 5787
EXPECTED_PRODUCTS = 249
COVERAGE_START = date(2026, 7, 1)
COVERAGE_END = date(2026, 9, 30)
COLUMNS = (
    "dataset_key", "source_row_number", "record_date", "period_label",
    "product_name", "source_sku", "source_unit_label", "quantity",
    "unit_classification", "sampled_unit_price", "reference_list_price",
    "source_line_count", "data_provenance", "is_synthetic",
    "source_provenance_status",
)


def env_value(path: Path, name: str) -> str:
    for raw in path.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        if key.strip() != name:
            continue
        value = value.strip()
        if len(value) >= 2 and value[0] == value[-1] and value[0] in "\"'":
            return value[1:-1]
        return value.split(" #", 1)[0].strip()
    raise ValueError(f"{name} is missing from the selected environment file")


def database_target(env_path: Path) -> list[str]:
    dsn = env_value(env_path, "DATABASE_URL")
    parsed = urlsplit(dsn)
    if parsed.scheme not in {"postgres", "postgresql"}:
        raise ValueError("DATABASE_URL must be a PostgreSQL URL")
    query = parse_qs(parsed.query)
    db_name = unquote(parsed.path.lstrip("/"))
    configured_host = parsed.hostname or query.get("host", [""])[0] or "/var/run/postgresql"
    port = parsed.port or int(query.get("port", ["5432"])[0])
    allowed_hosts = {"", "localhost", "127.0.0.1", "::1", "/var/run/postgresql"}
    if db_name != "smartstock" or port != 5433 or configured_host not in allowed_hosts:
        raise ValueError("Refusing non-local or unexpected target; expected the configured local smartstock database on port 5433")
    # Use local peer auth over the same verified PostgreSQL socket/port; no
    # .env credential is copied into process arguments or a temporary file.
    return ["-h", "/var/run/postgresql", "-p", str(port), "-U", "root", "-d", db_name]


def run_psql(connection: list[str], sql: str, *, capture: bool = True) -> str:
    proc = subprocess.run(
        ["psql", "-X", "-v", "ON_ERROR_STOP=1", "-q", "-A", "-t", "-F", "|", *connection],
        input=sql,
        text=True,
        stdout=subprocess.PIPE if capture else subprocess.DEVNULL,
        stderr=subprocess.PIPE,
        check=False,
    )
    if proc.returncode != 0:
        raise RuntimeError(f"psql failed (exit {proc.returncode}): {proc.stderr.strip()}")
    return proc.stdout.strip() if capture else ""


def decimal_text(value: object) -> str | None:
    if value is None or value == "":
        return None
    return format(Decimal(str(value)), "f")


def workbook_records(path: Path) -> tuple[list[tuple[object, ...]], str, int]:
    book = load_workbook(path, read_only=True, data_only=True)
    try:
        data = book["Historical_Sales_Data"]
        header = [str(v) if v is not None else "" for v in next(data.iter_rows(min_row=3, max_row=3, values_only=True))]
        expected_headers = [
            "Date", "Period", "Product Name", "SKU", "Source Unit Label", "Quantity",
            "Unit Classification", "Observed/Sampled Unit Price", "Reference List Price", "Source Line Count",
            "Data Provenance", "Month Key (formula)",
        ]
        if header != expected_headers:
            raise ValueError("The historical dataset workbook headers do not match the approved importer schema")
        records: list[tuple[object, ...]] = []
        dates: list[date] = []
        products: set[str] = set()
        for excel_row, values in enumerate(data.iter_rows(min_row=4, values_only=True), start=4):
            if not values or values[0] is None:
                continue
            record_date = values[0].date() if isinstance(values[0], datetime) else values[0]
            if not isinstance(record_date, date):
                raise ValueError(f"Invalid date in dataset row {excel_row}")
            if values[1] != "Simulated backfill" or not str(values[10] or "").startswith("SIMULATED"):
                raise ValueError("Refusing to seed a row without explicit synthetic provenance")
            product = str(values[2] or "").strip()
            if not product:
                raise ValueError(f"Missing product name in dataset row {excel_row}")
            if record_date.weekday() == 6 or not COVERAGE_START <= record_date <= COVERAGE_END:
                raise ValueError(f"Out-of-window or Sunday dataset row {excel_row}")
            source_sku = str(values[3]).strip() if values[3] else None
            month_key = values[11].date() if isinstance(values[11], datetime) else values[11]
            if month_key != date(record_date.year, record_date.month, 1):
                raise ValueError(f"Invalid month-key formula result in dataset row {excel_row}")
            records.append((
                DATASET_KEY, excel_row, record_date.isoformat(), values[1], product,
                source_sku, str(values[4] or "Not recorded in source"), decimal_text(values[5]),
                str(values[6] or "unknown"), decimal_text(values[7]), decimal_text(values[8]),
                int(values[9] or 0), str(values[10]), True, PROVENANCE,
            ))
            dates.append(record_date)
            products.add(product)
        metadata = {}
        quality = book["Provenance_and_Quality"]
        for row in quality.iter_rows(min_row=4, values_only=True):
            if row and row[0] is not None:
                metadata[str(row[0])] = row[1]
        source_hash = str(metadata.get("Source SHA-256", "")).lower()
        seed = int(metadata.get("Synthetic random seed", 0))
        if not re.fullmatch(r"[0-9a-f]{64}", source_hash):
            raise ValueError("The workbook does not contain a valid source workbook SHA-256")
        if len(records) != EXPECTED_ROWS or len(products) != EXPECTED_PRODUCTS:
            raise ValueError(f"Unexpected dataset dimensions: {len(records)} records, {len(products)} products")
        if min(dates) != COVERAGE_START or max(dates) != COVERAGE_END:
            raise ValueError(f"Unexpected activity date span: {min(dates)} through {max(dates)}")
        if len({(d.year, d.month) for d in dates}) != 3:
            raise ValueError("The dataset does not cover exactly three calendar months")
        return records, source_hash, seed
    finally:
        book.close()


def csv_bytes(records: list[tuple[object, ...]]) -> bytes:
    import io
    stream = io.StringIO(newline="")
    writer = csv.writer(stream, lineterminator="\n")
    writer.writerow(COLUMNS)
    writer.writerows(records)
    return stream.getvalue().encode("utf-8")


def existing_batch(connection: list[str]) -> str:
    exists = run_psql(
        connection,
        "SELECT COALESCE(to_regclass('smartstock_evidence.dataset_batches')::text, '');",
    )
    if not exists:
        return ""
    return run_psql(
        connection,
        "SELECT b.record_count, b.distinct_product_count, b.content_sha256, "
        "b.source_workbook_sha256, COUNT(r.source_row_number), "
        "COUNT(DISTINCT r.product_name) "
        "FROM smartstock_evidence.dataset_batches b "
        "LEFT JOIN smartstock_evidence.sales_product_days r USING (dataset_key) "
        f"WHERE b.dataset_key = '{DATASET_KEY}' "
        "GROUP BY b.record_count, b.distinct_product_count, b.content_sha256, b.source_workbook_sha256;",
    )


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--workbook", type=Path, default=ROOT / "manuscript-evidence/01_glassram_historical_sales.xlsx")
    parser.add_argument("--env-file", type=Path, default=ROOT / ".env")
    parser.add_argument("--backup", type=Path, help="Required for --apply: a verified mode-0600 pg_dump archive")
    parser.add_argument("--confirm-source-sha256", help="Required for --apply/--rehearse; must match the dry-run source workbook SHA-256")
    parser.add_argument("--confirm-content-sha256", help="Required for --apply/--rehearse; must match the dry-run dataset content SHA-256")
    parser.add_argument("--apply", action="store_true", help="Apply the isolated schema and seed atomically")
    parser.add_argument("--rehearse", action="store_true", help="Run the exact seed transaction and roll it back")
    args = parser.parse_args()

    connection = database_target(args.env_file)
    records, source_hash, seed = workbook_records(args.workbook)
    data = csv_bytes(records)
    content_hash = hashlib.sha256(data).hexdigest()
    product_count = len({str(row[4]) for row in records})
    existing = existing_batch(connection)
    if existing:
        fields = existing.split("|")
        expected = [str(EXPECTED_ROWS), str(EXPECTED_PRODUCTS), content_hash, source_hash, str(EXPECTED_ROWS), str(EXPECTED_PRODUCTS)]
        if fields != expected:
            raise ValueError("A batch with this dataset key already exists but does not match the current workbook; refusing replacement")
        print(json.dumps({"database": "smartstock (local .env target)", "dataset": DATASET_NAME, "records": EXPECTED_ROWS, "products": product_count, "already_seeded": True, "content_sha256": content_hash}, indent=2))
        return

    if args.apply and args.rehearse:
        raise ValueError("Choose only one of --apply or --rehearse")
    if not args.apply and not args.rehearse:
        print(json.dumps({"database": "smartstock (local .env target)", "dataset": DATASET_NAME, "coverage_start": str(COVERAGE_START), "coverage_end": str(COVERAGE_END), "calendar_months": 3, "records": len(records), "products": product_count, "sunday_rows": 0, "is_synthetic": True, "source_workbook_sha256": source_hash, "content_sha256": content_hash, "would_seed": True}, indent=2))
        return

    if not args.backup or not args.backup.is_file():
        raise ValueError("--apply requires an existing verified backup file")
    if args.confirm_source_sha256 != source_hash or args.confirm_content_sha256 != content_hash:
        raise ValueError("Apply/rehearse fingerprints must exactly match the immediately preceding dry-run source and dataset hashes")
    if args.backup.stat().st_mode & 0o777 != 0o600:
        raise ValueError("The database backup must have mode 0600")
    subprocess.run(["pg_restore", "--list", str(args.backup)], stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, check=True)
    if args.rehearse and run_psql(connection, "SELECT COALESCE(to_regnamespace('smartstock_evidence')::text, '');"):
        raise ValueError("Rehearsal expects the isolated evidence schema to be absent before the transaction")
    public_state_query = (
        "SELECT (SELECT COUNT(*) FROM public.products), (SELECT COUNT(*) FROM public.orders), "
        "(SELECT COUNT(*) FROM public.order_items), (SELECT COUNT(*) FROM public.deliveries), "
        "(SELECT COUNT(*) FROM public.stock_movements), "
        "(SELECT COALESCE(SUM(stock),0) FROM public.products);"
    )
    baseline_public_state = run_psql(connection, public_state_query)
    transaction_end = "ROLLBACK;" if args.rehearse else "COMMIT;"

    SCRATCH.mkdir(parents=True, exist_ok=True)
    csv_path: Path | None = None
    try:
        with tempfile.NamedTemporaryFile(prefix="smartstock_3m_", suffix=".csv", dir=SCRATCH, delete=False) as f:
            csv_path = Path(f.name)
            os.chmod(csv_path, 0o600)
            f.write(data)
        if "'" in str(csv_path) or "'" in str(ROOT / "db/migrations/20261211_create_smartstock_evidence_staging.sql"):
            raise ValueError("Unexpected quote in temporary or migration path")
        migration = ROOT / "db/migrations/20261211_create_smartstock_evidence_staging.sql"
        sql = f"""BEGIN;
\\i '{migration.as_posix()}'
CREATE TEMP TABLE _smartstock_seed_public_before AS
SELECT
  (SELECT COUNT(*) FROM public.products) AS products,
  (SELECT COUNT(*) FROM public.orders) AS orders,
  (SELECT COUNT(*) FROM public.order_items) AS order_items,
  (SELECT COUNT(*) FROM public.deliveries) AS deliveries,
  (SELECT COUNT(*) FROM public.stock_movements) AS stock_movements,
  (SELECT COALESCE(SUM(stock), 0) FROM public.products) AS total_stock;
INSERT INTO smartstock_evidence.dataset_batches
  (dataset_key, dataset_name, coverage_start, coverage_end, calendar_months,
   record_count, distinct_product_count, source_workbook_sha256, content_sha256,
   generation_seed, provenance_status)
VALUES
  ('{DATASET_KEY}', '{DATASET_NAME}', DATE '2026-07-01', DATE '2026-09-30', 3,
   {EXPECTED_ROWS}, {EXPECTED_PRODUCTS}, '{source_hash}', '{content_hash}', {seed}, '{PROVENANCE}');
\\copy smartstock_evidence.sales_product_days ({', '.join(COLUMNS)}) FROM '{csv_path.as_posix()}' WITH (FORMAT csv, HEADER true)
DO $$
DECLARE n_records INTEGER; n_products INTEGER; n_sundays INTEGER; n_non_synthetic INTEGER;
        d_min DATE; d_max DATE; before_state RECORD;
BEGIN
  SELECT COUNT(*), COUNT(DISTINCT product_name), MIN(record_date), MAX(record_date),
         COUNT(*) FILTER (WHERE EXTRACT(DOW FROM record_date) = 0),
         COUNT(*) FILTER (WHERE is_synthetic IS NOT TRUE)
    INTO n_records, n_products, d_min, d_max, n_sundays, n_non_synthetic
    FROM smartstock_evidence.sales_product_days WHERE dataset_key = '{DATASET_KEY}';
  IF n_records <> {EXPECTED_ROWS} OR n_products <> {EXPECTED_PRODUCTS}
     OR d_min <> DATE '2026-07-01' OR d_max <> DATE '2026-09-30'
     OR n_sundays <> 0 OR n_non_synthetic <> 0 THEN
    RAISE EXCEPTION '3-Month Historical Sales Dataset readback validation failed';
  END IF;
  SELECT * INTO before_state FROM _smartstock_seed_public_before;
  IF before_state.products <> (SELECT COUNT(*) FROM public.products)
     OR before_state.orders <> (SELECT COUNT(*) FROM public.orders)
     OR before_state.order_items <> (SELECT COUNT(*) FROM public.order_items)
     OR before_state.deliveries <> (SELECT COUNT(*) FROM public.deliveries)
     OR before_state.stock_movements <> (SELECT COUNT(*) FROM public.stock_movements)
     OR before_state.total_stock <> (SELECT COALESCE(SUM(stock), 0) FROM public.products) THEN
    RAISE EXCEPTION 'Public application data changed during evidence staging import';
  END IF;
END $$;
{transaction_end}
"""
        run_psql(connection, sql, capture=True)
    finally:
        if csv_path:
            csv_path.unlink(missing_ok=True)

    if args.rehearse:
        after_rehearsal_state = run_psql(connection, public_state_query)
        schema_after_rehearsal = run_psql(connection, "SELECT COALESCE(to_regnamespace('smartstock_evidence')::text, '');")
        if after_rehearsal_state != baseline_public_state or schema_after_rehearsal:
            raise RuntimeError("Rollback rehearsal changed database state or left the evidence schema behind")
        print(json.dumps({"database": "smartstock (local .env target)", "dataset": DATASET_NAME, "records": EXPECTED_ROWS, "products": product_count, "rehearsed": True, "rolled_back": True, "evidence_schema_persisted": False, "public_application_state_unchanged": True, "content_sha256": content_hash}, indent=2))
        return

    readback = run_psql(
        connection,
        "SELECT b.dataset_name, COUNT(r.source_row_number), COUNT(DISTINCT r.product_name), "
        "MIN(r.record_date), MAX(r.record_date), "
        "COUNT(*) FILTER (WHERE EXTRACT(DOW FROM r.record_date) = 0), "
        "COUNT(*) FILTER (WHERE r.is_synthetic IS TRUE), b.content_sha256 "
        "FROM smartstock_evidence.dataset_batches b "
        "JOIN smartstock_evidence.sales_product_days r USING (dataset_key) "
        f"WHERE b.dataset_key = '{DATASET_KEY}' "
        "GROUP BY b.dataset_name, b.content_sha256;",
    )
    expected_readback = f"{DATASET_NAME}|{EXPECTED_ROWS}|{EXPECTED_PRODUCTS}|2026-07-01|2026-09-30|0|{EXPECTED_ROWS}|{content_hash}"
    if readback != expected_readback:
        raise RuntimeError("Database readback did not match the seeded dataset aggregates")
    after_state = run_psql(
        connection,
        "SELECT (SELECT COUNT(*) FROM public.products), (SELECT COUNT(*) FROM public.orders), "
        "(SELECT COUNT(*) FROM public.order_items), (SELECT COUNT(*) FROM public.deliveries), "
        "(SELECT COUNT(*) FROM public.stock_movements), "
        "(SELECT COALESCE(SUM(stock),0) FROM public.products);",
    )
    print(json.dumps({"database": "smartstock (local .env target)", "dataset": DATASET_NAME, "records": EXPECTED_ROWS, "products": product_count, "coverage_start": str(COVERAGE_START), "coverage_end": str(COVERAGE_END), "calendar_months": 3, "sunday_rows": 0, "is_synthetic": True, "public_application_state_after": after_state, "content_sha256": content_hash, "seeded": True}, indent=2))


if __name__ == "__main__":
    main()
