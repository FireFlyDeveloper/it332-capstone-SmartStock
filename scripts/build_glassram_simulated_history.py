#!/usr/bin/env python3
"""Build a clearly labeled 3-Month Historical Sales Dataset simulation.

The source workbook is read-only. Customer names, contact details, addresses,
order identifiers, and payment data are never exported. The generated Jul-Sep
records are simulated from source-observed 14-operating-day product patterns;
they are not transactions or authentic client history.
"""
from __future__ import annotations

import argparse
import calendar
import hashlib
import json
import math
import random
import statistics
from collections import Counter, defaultdict
from datetime import date, datetime
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from importlib import import_module
from pathlib import Path
from typing import Any

try:
    openpyxl: Any = import_module("openpyxl")
    xlsxwriter: Any = import_module("xlsxwriter")
    load_workbook: Any = openpyxl.load_workbook
except ModuleNotFoundError as exc:
    raise SystemExit("Workbook generation requires openpyxl and xlsxwriter in the active Python environment.") from exc

SEED = 20261211
BACKFILL_MONTHS = ((2026, 7, 0.97, 1.03), (2026, 8, 1.00, 1.00), (2026, 9, 1.04, 0.97))
SOURCE_FIRST = date(2026, 10, 1)
SOURCE_LAST = date(2026, 10, 16)
SOURCE_SHEETS = ("Sales Order", "Sales Order Tracker", "Items Sold Tracker", "Price List")


def norm(value: Any) -> str:
    return " ".join(str(value or "").split()).casefold()


def as_date(value: Any) -> date | None:
    if isinstance(value, datetime):
        value = value.date()
    return value if isinstance(value, date) and value >= date(2000, 1, 1) else None


def as_decimal(value: Any) -> Decimal | None:
    if value is None or isinstance(value, bool):
        return None
    try:
        result = Decimal(str(value).replace(",", "").strip())
    except (InvalidOperation, ValueError):
        return None
    return result if result.is_finite() else None


def col_index(headers: list[str], name: str) -> int:
    try:
        return next(i for i, header in enumerate(headers) if norm(header) == norm(name))
    except StopIteration as exc:
        raise ValueError(f"Required source column is missing: {name}") from exc


def read_source(source: Path) -> tuple[dict[tuple[date, str], dict[str, Any]], dict[str, dict[str, Any]], dict[str, Any]]:
    if not source.is_file():
        raise FileNotFoundError(f"Source workbook not found: {source}")
    workbook_hash = hashlib.sha256(source.read_bytes()).hexdigest()
    book = load_workbook(source, read_only=True, data_only=True, keep_vba=True)
    missing = [name for name in SOURCE_SHEETS if name not in book.sheetnames]
    if missing:
        book.close()
        raise ValueError(f"Workbook is missing required sheets: {', '.join(missing)}")
    sheet_names = list(book.sheetnames)
    sheet_inventory = []
    sku_labels = {"sku", "product sku", "product code", "item code", "item no", "item number"}
    unit_labels = {"unit", "unit type", "unit_kind", "uom"}
    sku_label_present = False
    unit_label_present = False
    for name in sheet_names:
        sheet = book[name]
        nonempty_cells = 0
        formula_cells = 0
        for row in sheet.iter_rows(values_only=True):
            for value in row:
                if value is not None:
                    nonempty_cells += 1
                    if isinstance(value, str) and value.startswith("="):
                        formula_cells += 1
                    label = norm(value)
                    sku_label_present = sku_label_present or label in sku_labels
                    unit_label_present = unit_label_present or label in unit_labels
        sheet_inventory.append({
            "name": name, "rows": sheet.max_row, "columns": sheet.max_column,
            "nonempty_cells": nonempty_cells, "formula_cells": formula_cells,
        })

    # Keep only the order/date join in memory. Never export identifiers or PII.
    tracker = book["Sales Order Tracker"].iter_rows(values_only=True)
    tracker_headers = [str(v).strip() if v is not None else "" for v in next(tracker)]
    ti = {norm(h): i for i, h in enumerate(tracker_headers)}
    order_dates: dict[str, set[date]] = defaultdict(set)
    duplicate_order_ids = 0
    tracker_rows = 0
    tracker_status_blank = 0
    tracker_dates: set[date] = set()
    tracker_sundays = 0
    for row in tracker:
        if not any(v is not None for v in row):
            continue
        order_id = row[ti["so no."]] if ti.get("so no.") is not None else None
        if order_id is None or not str(order_id).strip():
            continue
        d = as_date(row[ti["date"]])
        tracker_rows += 1
        status_idx = ti.get("status")
        if status_idx is None or not str(row[status_idx] or "").strip():
            tracker_status_blank += 1
        if d is None:
            continue
        tracker_dates.add(d)
        tracker_sundays += d.weekday() == 6
        key = str(order_id).strip()
        if order_dates[key]:
            duplicate_order_ids += 1
        order_dates[key].add(d)

    items = book["Items Sold Tracker"].iter_rows(values_only=True)
    item_headers = [str(v).strip() if v is not None else "" for v in next(items)]
    ii = {norm(h): i for i, h in enumerate(item_headers)}
    required = ("SO No.", "Date", "Product", "QTY", "Unit Price")
    item_idx = {name: col_index(item_headers, name) for name in required}
    unit_columns = [h for h in item_headers if norm(h) in {"unit", "unit type", "unit_kind", "uom"}]

    # Aggregate observed source lines by date/product while preserving only fields
    # required for the anonymized dataset and evidence workbook.
    observed: dict[tuple[date, str], dict[str, Any]] = {}
    profiles: dict[str, dict[str, Any]] = {}
    line_rows = 0
    missing_date_lines = 0
    missing_product_lines = 0
    invalid_quantity_lines = 0
    fractional_quantity_lines = 0
    date_mismatch_lines = 0
    unmatched_order_lines = 0
    sunday_lines = 0
    valid_baseline_dates: set[date] = set()
    source_line_counts: Counter[tuple[date, str]] = Counter()

    for row in items:
        if not any(v is not None for v in row):
            continue
        order_id = str(row[item_idx["SO No."]] or "").strip()
        d = as_date(row[item_idx["Date"]])
        if d is None:
            missing_date_lines += 1
            continue
        pname = str(row[item_idx["Product"]] or "").strip()
        q = as_decimal(row[item_idx["QTY"]])
        price = as_decimal(row[item_idx["Unit Price"]])
        if not pname:
            missing_product_lines += 1
            continue
        if q is None or q <= 0 or price is None or price < 0:
            invalid_quantity_lines += 1
            continue
        line_rows += 1
        valid_baseline_dates.add(d)
        sunday_lines += d.weekday() == 6
        if order_id not in order_dates:
            unmatched_order_lines += 1
        elif d not in order_dates[order_id]:
            date_mismatch_lines += 1
            # Fail closed for the inconsistent source line; count only.
            continue
        key = norm(pname)
        entry = observed.setdefault((d, key), {
            "date": d, "product": pname, "quantity": Decimal(0),
            "weighted_price_numerator": Decimal(0), "source_line_count": 0,
            "provenance": "Observed workbook line items (daily product aggregate)",
            "record_type": "source_observed",
        })
        entry["quantity"] += q
        entry["weighted_price_numerator"] += q * price
        entry["source_line_count"] += 1
        source_line_counts[(d, key)] += 1

        profile = profiles.setdefault(key, {
            "name": pname, "source_total": Decimal(0), "source_lines": 0,
            "source_days": set(), "daily_qty": defaultdict(Decimal),
            "daily_price_qty": defaultdict(Decimal), "price_qty": [],
            "fractional_lines": 0, "weekday_open": Counter(),
            "weekday_positive": Counter(), "weekday_qty": defaultdict(list),
        })
        profile["source_total"] += q
        profile["source_lines"] += 1
        profile["source_days"].add(d)
        profile["daily_qty"][d] += q
        profile["daily_price_qty"][d] += q * price
        profile["price_qty"].append((price, q))
        if q != q.to_integral_value():
            fractional_quantity_lines += 1
            profile["fractional_lines"] += 1

    if tracker_sundays or sunday_lines:
        raise ValueError("Source workbook contains Sunday activity; inspect before simulation.")
    if not valid_baseline_dates:
        raise ValueError("No dated item sales were found in the source workbook.")
    if min(valid_baseline_dates) != SOURCE_FIRST or max(valid_baseline_dates) != SOURCE_LAST:
        raise ValueError(
            "The supplied attachment no longer matches the verified source date window "
            f"{SOURCE_FIRST} through {SOURCE_LAST}; found {min(valid_baseline_dates)} through {max(valid_baseline_dates)}."
        )
    if len(valid_baseline_dates) != 14:
        raise ValueError(f"Expected 14 operating dates; found {len(valid_baseline_dates)}.")

    if missing_date_lines or missing_product_lines or invalid_quantity_lines:
        raise ValueError("Source quality errors require review before generating a dataset.")
    if date_mismatch_lines > 1 or unmatched_order_lines:
        raise ValueError("Unexpected source order/date mismatch; stop and review the workbook.")

    # Product weekday profiles based on the 14 source operating dates.
    open_dates_by_weekday = Counter(d.weekday() for d in valid_baseline_dates)
    for key, profile in profiles.items():
        for d in profile["source_days"]:
            profile["weekday_positive"][d.weekday()] += 1
        profile["weekday_qty"] = defaultdict(list)
        profile["positive_daily_qty"] = []
        for d, q in profile["daily_qty"].items():
            if q > 0 and d.weekday() != 6:
                profile["weekday_qty"][d.weekday()].append(q)
                profile["positive_daily_qty"].append(q)
        profile["weekday_open"] = open_dates_by_weekday.copy()

    # The workbook's Price List is an unlabeled product/price list.
    price_list: dict[str, Decimal] = {}
    price_rows = 0
    duplicate_price_names = 0
    for row in book["Price List"].iter_rows(values_only=True):
        if not row or len(row) < 2:
            continue
        name = str(row[0] or "").strip()
        value = as_decimal(row[1])
        if not name or value is None or value < 0:
            continue
        price_rows += 1
        key = norm(name)
        if key in price_list:
            duplicate_price_names += 1
        else:
            price_list[key] = value
    book.close()

    for entry in observed.values():
        qty = entry["quantity"]
        entry["unit_price"] = entry["weighted_price_numerator"] / qty if qty else Decimal(0)
        entry["reference_price"] = price_list.get(norm(entry["product"]))
    ranked = sorted(profiles, key=lambda k: (profiles[k]["source_total"], k))
    n = len(ranked)
    for pos, key in enumerate(ranked):
        p = profiles[key]
        p["demand_tier"] = "low" if pos < n / 3 else "moderate" if pos < 2 * n / 3 else "high"
        p["reference_price"] = price_list.get(key)
        p["has_fractional_source_quantity"] = p["fractional_lines"] > 0
        p["backfill_eligible"] = not p["has_fractional_source_quantity"]

    metadata = {
        "source_file": source.name, "source_sha256": workbook_hash, "source_path": "User-supplied attachment (read-only)",
        "workbook_sheets": sheet_names, "workbook_sheet_inventory": sheet_inventory,
        "tracker_order_rows": tracker_rows,
        "tracker_status_blank_rows": tracker_status_blank, "tracker_distinct_dates": len(tracker_dates),
        "tracker_sunday_orders": tracker_sundays, "tracker_duplicate_order_id_rows": duplicate_order_ids,
        "source_date_start": str(min(valid_baseline_dates)),
        "source_date_end": str(max(valid_baseline_dates)), "source_operating_dates": len(valid_baseline_dates),
        "source_line_items_valid": line_rows, "source_line_items_included": sum(source_line_counts.values()),
        "source_line_items_date_mismatch_excluded": date_mismatch_lines,
        "source_line_items_unmatched_order": unmatched_order_lines,
        "source_fractional_quantity_lines": fractional_quantity_lines,
        "source_product_count": len(profiles), "price_list_rows": price_rows,
        "price_list_unique_products": len(price_list),
        "products_price_list_matched": len(set(profiles) & set(price_list)),
        "products_missing_price_list": len(set(profiles) - set(price_list)),
        "duplicate_price_list_names": duplicate_price_names,
        "sku_column_present": sku_label_present or any(norm(h) in {"sku", "product sku", "product code"} for h in item_headers),
        "unit_column_present": bool(unit_columns) or unit_label_present,
        "status_values_all_blank": tracker_rows == tracker_status_blank,
        "synthetic_seed": SEED,
        "backfill_months": [f"{year}-{month:02d}" for year, month, _, _ in BACKFILL_MONTHS],
        "backfill_rule": "Deterministic weekday-shrunk sale probability and source-derived positive daily quantities; product-level three-month totals are normalized to source quantity per operating day with slight month factors; no Sundays; synthetic provenance on every generated row.",
        "caveat": "The attached workbook has no SKU or unit-type field and all 493 tracker status cells are blank. Generated rows are synthetic simulations, not authentic transactions. Source rows are workbook-observed aggregates; original provenance was not independently authenticated.",
    }
    return observed, profiles, metadata


def simulate(observed: dict[tuple[date, str], dict[str, Any]], profiles: dict[str, dict[str, Any]]) -> list[dict[str, Any]]:
    rng = random.Random(SEED)
    open_days = sorted({d for d, _ in observed if d.weekday() != 6})
    if len(open_days) != 14:
        raise ValueError(f"Observed source product groups cover {len(open_days)} days, expected 14.")
    baseline_open_by_weekday = Counter(d.weekday() for d in open_days)
    simulated: list[dict[str, Any]] = []
    month_parameters = {m: (volume, occurrence) for _, m, volume, occurrence in BACKFILL_MONTHS}
    for year, month, _, _ in BACKFILL_MONTHS:
        days_in_month = calendar.monthrange(year, month)[1]
        volume_factor, occurrence_factor = month_parameters[month]
        for day_num in range(1, days_in_month + 1):
            d = date(year, month, day_num)
            if d.weekday() == 6:
                continue
            for key, profile in sorted(profiles.items()):
                if not profile["backfill_eligible"]:
                    continue
                overall_rate = len(profile["source_days"]) / len(open_days)
                weekday_open = baseline_open_by_weekday[d.weekday()]
                weekday_positive = profile["weekday_positive"][d.weekday()]
                # Two pseudo-observations shrink the sparse weekday rate toward
                # the observed overall rate instead of overfitting 14 days.
                weekday_rate = (weekday_positive + 2 * overall_rate) / (weekday_open + 2)
                probability = min(0.98, weekday_rate * occurrence_factor)
                if rng.random() >= probability:
                    continue
                q_distribution = profile["weekday_qty"].get(d.weekday()) or profile["positive_daily_qty"]
                if not q_distribution:
                    continue
                sample_qty = rng.choice(q_distribution)
                qty = max(1, int(round(float(sample_qty) * volume_factor * rng.uniform(0.94, 1.06))))
                prices = profile["price_qty"]
                sampled_price = rng.choice(prices)[0] if prices else Decimal(0)
                simulated.append({
                    "date": d, "product": profile["name"], "quantity": Decimal(qty),
                    "unit_price": sampled_price, "reference_price": profile["reference_price"],
                    "source_line_count": 0,
                    "provenance": f"SIMULATED deterministic backfill; seed={SEED}; not a transaction",
                    "record_type": "simulated_backfill",
                })
    # Normalize cumulative generated quantities to the source-derived expected
    # three-month volume. This preserves product demand tiers while retaining
    # random daily placement, weekday shape, and within-month quantity variance.
    monthly_open_days = {
        month: sum(
            1 for day_num in range(1, calendar.monthrange(year, month)[1] + 1)
            if date(year, month, day_num).weekday() != 6
        )
        for year, month, _, _ in BACKFILL_MONTHS
    }
    volume_factors = {month: volume for _, month, volume, _ in BACKFILL_MONTHS}
    total_scale = sum(
        Decimal(monthly_open_days[month]) * Decimal(str(volume_factors[month]))
        for _, month, _, _ in BACKFILL_MONTHS
    ) / Decimal(len(open_days))
    by_product: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for row in simulated:
        by_product[norm(row["product"])].append(row)
    all_backfill_days = [
        date(year, month, day_num)
        for year, month, _, _ in BACKFILL_MONTHS
        for day_num in range(1, calendar.monthrange(year, month)[1] + 1)
        if date(year, month, day_num).weekday() != 6
    ]
    for key, profile in sorted(profiles.items()):
        if not profile["backfill_eligible"] or profile["source_total"] <= 0:
            continue
        product_rows = by_product[key]
        if not product_rows:
            expected_occurrences = max(1, int((Decimal(len(profile["source_days"])) * total_scale).to_integral_value(rounding=ROUND_HALF_UP)))
            available = list(all_backfill_days)
            for _ in range(min(expected_occurrences, len(available))):
                weights = [1 + profile["weekday_positive"][d.weekday()] for d in available]
                chosen = rng.choices(available, weights=weights, k=1)[0]
                available.remove(chosen)
                distribution = profile["weekday_qty"].get(chosen.weekday()) or profile["positive_daily_qty"]
                quantity_sample = rng.choice(distribution)
                volume_factor = Decimal(str(volume_factors[chosen.month]))
                quantity = max(1, int(round(float(quantity_sample * volume_factor) * rng.uniform(0.94, 1.06))))
                price = rng.choice(profile["price_qty"])[0] if profile["price_qty"] else Decimal(0)
                row = {
                    "date": chosen, "product": profile["name"], "quantity": Decimal(quantity),
                    "unit_price": price, "reference_price": profile["reference_price"],
                    "source_line_count": 0,
                    "provenance": f"SIMULATED deterministic backfill; seed={SEED}; not a transaction",
                    "record_type": "simulated_backfill",
                }
                simulated.append(row)
                product_rows.append(row)
        current_total = sum((row["quantity"] for row in product_rows), Decimal(0))
        if not product_rows or current_total <= 0:
            continue
        target_total = max(
            len(product_rows),
            int((profile["source_total"] * total_scale).to_integral_value(rounding=ROUND_HALF_UP)),
        )
        remaining = target_total - len(product_rows)
        weights = [float(row["quantity"] / current_total) for row in product_rows]
        raw_allocations = [remaining * weight for weight in weights]
        base_allocations = [int(value) for value in raw_allocations]
        leftover = remaining - sum(base_allocations)
        remainder_order = sorted(
            range(len(product_rows)),
            key=lambda i: (-(raw_allocations[i] - base_allocations[i]), product_rows[i]["date"], i),
        )
        for i, row in enumerate(product_rows):
            extra = 1 if i in remainder_order[:leftover] else 0
            row["quantity"] = Decimal(1 + base_allocations[i] + extra)
    if any(row["date"].weekday() == 6 for row in simulated):

        raise AssertionError("Synthetic Sunday row generated.")
    if any(row["quantity"] != row["quantity"].to_integral_value() for row in simulated):
        raise AssertionError("Synthetic quantity is not a whole number.")
    return simulated


def rank_correlation(a: list[float], b: list[float]) -> float | None:
    if len(a) < 2:
        return None
    def ranks(values: list[float]) -> list[float]:
        order = sorted(range(len(values)), key=lambda i: values[i])
        out = [0.0] * len(values)
        i = 0
        while i < len(order):
            j = i + 1
            while j < len(order) and values[order[j]] == values[order[i]]:
                j += 1
            rank = (i + 1 + j) / 2
            for k in order[i:j]: out[order[k]] = rank
            i = j
        return out
    ra, rb = ranks(a), ranks(b)
    ma, mb = statistics.mean(ra), statistics.mean(rb)
    cov = sum((x-ma)*(y-mb) for x,y in zip(ra,rb))
    den = math.sqrt(sum((x-ma)**2 for x in ra) * sum((y-mb)**2 for y in rb))
    return cov/den if den else None


def write_dataset(path: Path, records: list[dict[str, Any]], profiles: dict[str, dict[str, Any]], metadata: dict[str, Any], simulated: list[dict[str, Any]]) -> None:
    if path.exists():
        raise FileExistsError(f"Refusing to overwrite existing output: {path}; remove it or choose another path.")
    path.parent.mkdir(parents=True, exist_ok=True)
    by_product_sim = Counter(norm(r["product"]) for r in simulated)
    workbook = xlsxwriter.Workbook(str(path))
    workbook.set_properties({"title": "3-Month Historical Sales Dataset", "subject": "Clearly labeled synthetic demand simulation; not authentic transactions", "author": "SmartStock evidence generator", "created": datetime(2026, 12, 11, 0, 0, 0)})
    header_fmt = workbook.add_format({"bold": True, "bg_color": "#1F4E78", "font_color": "#FFFFFF", "border": 1, "text_wrap": True})
    title_fmt = workbook.add_format({"bold": True, "font_size": 16, "font_color": "#1F1F1F"})
    note_fmt = workbook.add_format({"text_wrap": True, "font_color": "#7F1D1D", "bg_color": "#FEE2E2", "valign": "top"})
    date_fmt = workbook.add_format({"num_format": "yyyy-mm-dd"})
    qty_fmt = workbook.add_format({"num_format": "#,##0.00;[Red]-#,##0.00"})
    money_fmt = workbook.add_format({"num_format": "#,##0.00"})
    data = workbook.add_worksheet("Historical_Sales_Data")
    data.freeze_panes(3, 0)
    data.write(0, 0, "3-Month Historical Sales Dataset", title_fmt)
    data.merge_range(1, 0, 1, 11, "All July–September 2026 rows are simulated from the supplied workbook's product, price, and volume patterns; they are not observed transactions. October source-sample rows are excluded. No customer, contact, address, order ID, or payment data is included.", note_fmt)
    headers = ["Date", "Period", "Product Name", "SKU", "Source Unit Label", "Quantity", "Unit Classification", "Observed/Sampled Unit Price", "Reference List Price", "Source Line Count", "Data Provenance", "Month Key (formula)"]
    for c, h in enumerate(headers): data.write(2, c, h, header_fmt)
    for i, row in enumerate(records, start=3):
        period = "Simulated backfill" if row["record_type"] == "simulated_backfill" else "Source sample (observed)"
        vals = [row["date"], period, row["product"], "", "Not recorded in source", float(row["quantity"]), "unknown — unit not supplied", float(row["unit_price"]), float(row["reference_price"]) if row.get("reference_price") is not None else None, int(row["source_line_count"]), row["provenance"]]
        for c, v in enumerate(vals):
            if c == 0: data.write_datetime(i, c, datetime(v.year, v.month, v.day), date_fmt)
            elif c == 5: data.write_number(i, c, v, qty_fmt)
            elif c in (7, 8) and v is not None: data.write_number(i, c, v, money_fmt)
            elif v is None: data.write_blank(i, c, None)
            else: data.write(i, c, v)
        data.write_formula(i, 11, f"=DATE(YEAR(A{i+1}),MONTH(A{i+1}),1)", date_fmt, excel_date_serial(date(row["date"].year, row["date"].month, 1)))
    for c, w in enumerate([13, 24, 34, 12, 24, 14, 32, 22, 20, 18, 70, 20]): data.set_column(c, c, w)
    data.autofilter(2, 0, 2 + len(records), len(headers) - 1)

    profile_sheet = workbook.add_worksheet("Product_Profile")
    profile_sheet.freeze_panes(2, 0)
    profile_sheet.write(0, 0, "Reference Sample Product Profile", title_fmt)
    profile_sheet.merge_range(1, 0, 1, 8, "This profile is a simulation input, not part of the 3-Month Historical Sales Dataset. SKU and physical unit are not present in the source. Unit classification is intentionally unknown; numeric demand evaluation is not an operational restock recommendation.", note_fmt)
    pheaders = ["Product Name", "Source Quantity (Oct 1–16)", "Source Positive Days", "Source Line Count", "Demand Tier (source rank)", "Source Quantity Has Fractions?", "Synthetic Backfill Rows", "Reference List Price", "Unit Classification"]
    for c, h in enumerate(pheaders): profile_sheet.write(2, c, h, header_fmt)
    for i, (key, p) in enumerate(sorted(profiles.items(), key=lambda kv: kv[1]["name"].casefold()), start=3):
        vals = [p["name"], float(p["source_total"]), len(p["source_days"]), p["source_lines"], p["demand_tier"], "Yes" if p["has_fractional_source_quantity"] else "No", by_product_sim[key], float(p["reference_price"]) if p["reference_price"] is not None else None, "unknown — no source unit field"]
        for c, v in enumerate(vals):
            if v is None: profile_sheet.write_blank(i, c, None)
            elif c == 1: profile_sheet.write_number(i, c, v, qty_fmt)
            elif c == 7: profile_sheet.write_number(i, c, v, money_fmt)
            else: profile_sheet.write(i, c, v)
    for c, w in enumerate([34, 24, 18, 16, 22, 26, 23, 21, 32]): profile_sheet.set_column(c, c, w)
    profile_sheet.autofilter(2, 0, 2 + len(profiles), len(pheaders) - 1)

    quality = workbook.add_worksheet("Provenance_and_Quality")
    quality.set_column(0, 0, 44); quality.set_column(1, 1, 100)
    quality.write(0, 0, "3-Month Historical Sales Dataset — provenance, method, and limitations", title_fmt)
    quality.write(2, 0, "Measure", header_fmt); quality.write(2, 1, "Value / interpretation", header_fmt)
    rows = [
        ("Source workbook", metadata["source_file"]), ("Source SHA-256", metadata["source_sha256"]),
        ("Source path", metadata["source_path"]), ("Workbook sheets inspected", "; ".join(f"{sheet['name']} ({sheet['rows']}×{sheet['columns']}; {sheet['formula_cells']} formula cells)" for sheet in metadata["workbook_sheet_inventory"])),
        ("Source-observed period", f"{metadata['source_date_start']} through {metadata['source_date_end']}"),
        ("Distinct source operating dates", metadata["source_operating_dates"]),
        ("Source orders (status blank for all)", metadata["tracker_order_rows"]),
        ("Source item lines included", metadata["source_line_items_included"]),
        ("Source date mismatch lines excluded", metadata["source_line_items_date_mismatch_excluded"]),
        ("Source products", metadata["source_product_count"]),
        ("Price list unique products", metadata["price_list_unique_products"]),
        ("Products matched to price list", metadata["products_price_list_matched"]),
        ("Products with no price-list match", metadata["products_missing_price_list"]),
        ("Fractional source quantity lines", metadata["source_fractional_quantity_lines"]),
        ("SKU field present", "No"), ("Physical unit field present", "No"),
        ("Dataset name", "3-Month Historical Sales Dataset"),
        ("Dataset calendar coverage", "2026-07-01 through 2026-09-30; three complete calendar months"),
        ("Dataset activity date span", f"{min(r['date'] for r in records)} through {max(r['date'] for r in records)}"),
        ("Dataset product-day records", len(records)),
        ("Distinct products represented in dataset rows", len({norm(r["product"]) for r in records})),
        ("Dataset Sunday rows", sum(r["date"].weekday() == 6 for r in records)),
        ("Synthetic backfill period", "2026-07-01 through 2026-09-30; three complete calendar months"),
        ("Synthetic random seed", SEED), ("Synthetic Sunday rows", 0),
        ("Backfill method", "Weekday-specific sale rates are shrunk toward each product's overall source rate. Positive daily quantity is sampled from source-observed quantities, then each eligible product's total is normalized to its source quantity per operating day over the 79 backfill operating days, with small month-level occurrence/volume factors and bounded daily jitter. Quantities are whole numbers. Products with fractional source quantities are withheld from simulation; unit type remains unknown."),
        ("Source record status caveat", "All tracker status cells are blank; completed/cancelled lifecycle state is not verified."),
        ("Currency and acquisition-cost caveat", "Source currency is not explicitly identified. Listed/sold prices are selling-price references, not supplier acquisition costs or procurement spending."),
        ("Simulation caveat", "Generated July–September values are hypothetical simulated demand observations derived from the source sample. Do not call them authentic historical transactions, client performance, or provider outputs."),
    ]
    for r, (k, v) in enumerate(rows, start=3): quality.write(r, 0, k); quality.write(r, 1, v)
    workbook.close()


def round_two_decimal(value: Decimal) -> Decimal:
    return (value + Decimal("0.0000000000000002")).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


def excel_date_serial(value: date) -> int:
    return (value - date(1899, 12, 30)).days


def safe_write_formula(ws: Any, row: int, col: int, formula: str, fmt: Any, cached: Any) -> None:
    ws.write_formula(row, col, formula, fmt, cached if cached is not None else "")


def run_ses_eval(path: Path, records: list[dict[str, Any]], profiles: dict[str, dict[str, Any]], chart_path: Path) -> dict[str, Any]:
    if path.exists():
        raise FileExistsError(f"Refusing to overwrite existing output: {path}; remove it or choose another path.")
    path.parent.mkdir(parents=True, exist_ok=True)
    wb = xlsxwriter.Workbook(str(path))
    wb.set_properties({"title": "3-Month Historical Sales Dataset — SES Evaluation", "subject": "Formula-driven backtest with simulated July–September observations", "author": "SmartStock evidence generator", "created": datetime(2026, 12, 11, 0, 0, 0)})
    wb.set_calc_mode("auto")
    title = wb.add_format({"bold": True, "font_size": 15})
    note = wb.add_format({"text_wrap": True, "bg_color": "#FEE2E2", "font_color": "#7F1D1D", "valign": "top"})
    header = wb.add_format({"bold": True, "bg_color": "#1F4E78", "font_color": "#FFFFFF", "border": 1, "text_wrap": True, "valign": "top"})
    num_fmt = wb.add_format({"num_format": "#,##0.00;[Red]-#,##0.00"})
    int_fmt = wb.add_format({"num_format": "0"})
    pct_fmt = wb.add_format({"num_format": "0.0%"})
    alpha_fmt = wb.add_format({"num_format": "0.0"})
    text_wrap = wb.add_format({"text_wrap": True, "valign": "top"})

    rows = sorted(records, key=lambda r: (r["date"], norm(r["product"]), r["record_type"]))
    if not rows or any(r["record_type"] != "simulated_backfill" for r in rows):
        wb.close(); raise ValueError("The SES evaluation requires only the three-month simulated dataset rows.")
    if {r["date"].month for r in rows} != {7, 8, 9} or any(r["date"].weekday() == 6 for r in rows):
        wb.close(); raise ValueError("The SES evaluation dataset must cover July–September 2026 with no Sunday rows.")
    ds = wb.add_worksheet("Historical_Sales_Data")
    ds.write(0, 0, "3-Month Historical Sales Dataset — daily product observations", title)
    ds.merge_range(1, 0, 1, 11, "All rows cover July 1–September 30, 2026 and are simulated from the supplied workbook's product, price, and volume patterns; they are not observed transactions. October source-sample rows are excluded. No customer/order IDs or contact data are included; unit type is unknown.", note)
    data_headers = ["Date", "Period", "Product Name", "SKU", "Source Unit Label", "Quantity", "Unit Classification", "Unit Price", "Reference List Price", "Source Line Count", "Data Provenance", "Month Key (formula)"]
    for c, h in enumerate(data_headers): ds.write(2, c, h, header)
    first_data_excel = 4
    last_data_excel = first_data_excel + len(rows) - 1
    date_fmt = wb.add_format({"num_format": "yyyy-mm-dd"})
    for i, r in enumerate(rows, start=3):
        d = r["date"]
        vals = [datetime(d.year,d.month,d.day), "Simulated backfill" if r["record_type"] == "simulated_backfill" else "Source-observed sample", r["product"], "", "Not recorded", float(r["quantity"]), "unknown", float(r["unit_price"]), float(r["reference_price"]) if r.get("reference_price") is not None else None, r["source_line_count"], r["provenance"]]
        for c, v in enumerate(vals):
            if c == 0: ds.write_datetime(i,c,v,date_fmt)
            elif c == 5: ds.write_number(i,c,v,num_fmt)
            elif c in (7,8) and v is not None: ds.write_number(i,c,v,num_fmt)
            elif v is None: ds.write_blank(i,c,None)
            else: ds.write(i,c,v)
        ds.write_formula(i,11,f"=DATE(YEAR(A{i+1}),MONTH(A{i+1}),1)",date_fmt,excel_date_serial(date(d.year,d.month,1)))
    for c,w in enumerate([13,22,34,12,22,14,18,16,20,18,74,20]): ds.set_column(c,c,w)
    ds.freeze_panes(3,0); ds.autofilter(2,0,2+len(rows),len(data_headers)-1)

    dataset_product_keys = {norm(r["product"]) for r in rows}
    product_keys = sorted(dataset_product_keys, key=lambda k: profiles[k]["name"].casefold())
    monthly_actual: dict[str, dict[str, Decimal]] = {k:{"jul":Decimal(0),"aug":Decimal(0),"sep":Decimal(0)} for k in product_keys}
    for r in rows:
        key=norm(r["product"]); d=r["date"]
        if d.year==2026 and d.month==7: monthly_actual[key]["jul"]+=r["quantity"]
        elif d.year==2026 and d.month==8: monthly_actual[key]["aug"]+=r["quantity"]
        elif d.year==2026 and d.month==9: monthly_actual[key]["sep"]+=r["quantity"]


    mo = wb.add_worksheet("Monthly_Sales_Per_Product")
    mo.write(0,0,"3-Month Historical Sales Dataset — monthly sales per product",title)
    mo.merge_range(1,0,1,9,"July–September formulas total simulated full-month observations. October source-sample rows are not part of this 3-Month Historical Sales Dataset. Numeric measures are shown without physical unit labels because the source has no unit field.",note)
    mh=["Product Name","SKU","Source Unit Label","Unit Classification","Jul 2026 (synthetic)","Aug 2026 (synthetic)","Sep 2026 (synthetic)","Backfill Eligible","Source Positive Dates","Reference Sample Quantity"]
    for c,h in enumerate(mh): mo.write(2,c,h,header)
    monthly_row={}
    month_col={"jul":4,"aug":5,"sep":6}
    for idx,key in enumerate(product_keys,start=3):
        p=profiles[key]; ex=idx+1; monthly_row[key]=idx
        mo.write(idx,0,p["name"]); mo.write_blank(idx,1,None); mo.write(idx,2,"Not recorded"); mo.write(idx,3,"unknown — not operationally classified")
        for label,month in (("jul",7),("aug",8),("sep",9)):
            start=datetime(2026,month,1); end=datetime(2026,month+1,1)
            col=month_col[label]
            formula=(f'=SUMIFS(Historical_Sales_Data!$F${first_data_excel}:$F${last_data_excel},'
                     f'Historical_Sales_Data!$C${first_data_excel}:$C${last_data_excel},$A{ex},'
                     f'Historical_Sales_Data!$A${first_data_excel}:$A${last_data_excel},">="&DATE({start.year},{start.month},{start.day}),'
                     f'Historical_Sales_Data!$A${first_data_excel}:$A${last_data_excel},"<"&DATE({end.year},{end.month},{end.day}))')
            safe_write_formula(mo,idx,col,formula,num_fmt,float(monthly_actual[key][label]))
        mo.write(idx,7,"Yes" if p["backfill_eligible"] else "No — fractional source quantities withheld from simulated backfill")
        mo.write_number(idx,8,len(p["source_days"]),int_fmt); mo.write_number(idx,9,float(p["source_total"]),num_fmt)
    for c,w in enumerate([34,12,20,34,23,23,23,58,21,24]): mo.set_column(c,c,w)
    mo.freeze_panes(3,4); mo.autofilter(2,0,2+len(product_keys),len(mh)-1)

    # Representative product: top source-demand product eligible for whole-unit simulation.
    chart_key=max((k for k in product_keys if profiles[k]["backfill_eligible"] and any(monthly_actual[k][m]>0 for m in ("jul","aug","sep"))),key=lambda k:(profiles[k]["source_total"],profiles[k]["name"].casefold()),default=product_keys[0])
    representative=profiles[chart_key]["name"]; rep_excel=monthly_row[chart_key]+1

    step=wb.add_worksheet("Step_By_Step_SES")
    step.write(0,0,"3-Month Historical Sales Dataset — step-by-step SES",title)
    step.merge_range(1,0,1,5,"Forecasts for August/September use only earlier months. F1 = A1. This short-history illustration does not meet the app's minimum of three positive prior months. October source-sample rows are excluded from this dataset and evaluation.",note)
    step.write(2,0,"Representative product",header); step.write(2,1,representative,text_wrap); step.write(2,3,"Alpha",header); step.write_number(2,4,0.3,alpha_fmt)
    sh=["Period","Actual Quantity","SES Forecast (α=0.3)","Information used","Absolute Error","Evaluation Status"]
    for c,h in enumerate(sh): step.write(4,c,h,header)
    labels=[("Jul 2026","jul"),("Aug 2026","aug"),("Sep 2026","sep")]
    actual_sequence=[monthly_actual[chart_key][k] for _,k in labels]
    forecast_sequence=[actual_sequence[0],actual_sequence[0],round_two_decimal(Decimal("0.3")*actual_sequence[1]+Decimal("0.7")*actual_sequence[0])]
    for n,(label,key) in enumerate(labels):
        r=5+n; excel=r+1; step.write(r,0,label)
        data_letter=xlsxwriter.utility.xl_col_to_name(month_col[key])
        safe_write_formula(step,r,1,f'=Monthly_Sales_Per_Product!{data_letter}{rep_excel}',num_fmt,float(actual_sequence[n]))
        if key=="jul": formula=f'=B{excel}'
        elif key in ("aug","sep"): formula=f'=ROUND($E$3*B{excel-1}+(1-$E$3)*C{excel-1},2)'
        cached=float(forecast_sequence[n])
        safe_write_formula(step,r,2,formula,num_fmt,cached)
        info="Initialization; no prior month" if key=="jul" else "Uses actuals only through the prior month"
        step.write(r,3,info,text_wrap)
        err=abs(actual_sequence[n]-forecast_sequence[n]) if forecast_sequence[n] is not None and key!="jul" else None
        safe_write_formula(step,r,4,f'=IF(A{excel}="Jul 2026","",ABS(B{excel}-C{excel}))',num_fmt,float(err) if err is not None else "")
        step.write(r,5,"Initialization" if key=="jul" else "Backtest")
    for c,w in enumerate([20,22,22,44,18,24]): step.set_column(c,c,w)
    step.freeze_panes(5,0)

    back=wb.add_worksheet("Historical_Backtesting")
    back.write(0,0,"3-Month Historical Sales Dataset — rolling one-step backtest",title)
    back.merge_range(1,0,1,9,"Only August and September 2026 are scored for short-history sensitivity: August uses July; September uses July–August. These targets fall below the app's three-positive-prior-month threshold, so these are not production-eligible accuracy results.",note)
    bh=["Product Name","Target Month","Actual","SES Forecast α=0.3","SES Absolute Error","Previous-Month Naive Forecast","Naive Absolute Error","Training Cutoff","Positive Training Months","Scored (short-history)"]
    for c,h in enumerate(bh): back.write(2,c,h,header)
    back_rows={}; back_numeric={}
    for key in product_keys:
        mr=monthly_row[key]+1; actual=monthly_actual[key]
        for target,actual_key,prior_keys in (("Aug 2026","aug",("jul",)),("Sep 2026","sep",("jul","aug"))):
            r=3+len(back_rows); ex=r+1; back_rows[(key,target)]=r
            back.write(r,0,profiles[key]["name"]); back.write(r,1,target)
            actual_letter=xlsxwriter.utility.xl_col_to_name(month_col[actual_key])
            safe_write_formula(back,r,2,f'=Monthly_Sales_Per_Product!{actual_letter}{mr}',num_fmt,float(actual[actual_key]))
            if target=="Aug 2026":
                ses=actual["jul"]; ses_formula=f'=Monthly_Sales_Per_Product!E{mr}'; naive=actual["jul"]; naive_formula=ses_formula
            else:
                ses=round_two_decimal(Decimal("0.3")*actual["aug"]+Decimal("0.7")*actual["jul"])
                ses_formula=f'=ROUND(0.3*Monthly_Sales_Per_Product!F{mr}+0.7*Monthly_Sales_Per_Product!E{mr},2)'
                naive=actual["aug"]; naive_formula=f'=Monthly_Sales_Per_Product!F{mr}'
            train_count=sum(actual[k]>0 for k in prior_keys); eligible=train_count>0
            safe_write_formula(back,r,3,ses_formula,num_fmt,float(ses))
            safe_write_formula(back,r,4,f'=IF(J{ex}="Yes",ABS(C{ex}-D{ex}),"")',num_fmt,float(abs(actual[actual_key]-ses)) if eligible else "")
            safe_write_formula(back,r,5,naive_formula,num_fmt,float(naive))
            safe_write_formula(back,r,6,f'=IF(J{ex}="Yes",ABS(C{ex}-F{ex}),"")',num_fmt,float(abs(actual[actual_key]-naive)) if eligible else "")
            back.write(r,7,"Jul 2026" if target=="Aug 2026" else "Aug 2026")
            count_formula=f'=COUNTIF(Monthly_Sales_Per_Product!E{mr}:E{mr},">0")' if target=="Aug 2026" else f'=COUNTIF(Monthly_Sales_Per_Product!E{mr}:F{mr},">0")'
            safe_write_formula(back,r,8,count_formula,int_fmt,train_count)
            back.write(r,9,"Yes" if eligible else "No — no positive training history")
            back_numeric[(key,target)]={"actual":actual[actual_key],"ses":ses,"naive":naive,"ses_abs":abs(actual[actual_key]-ses) if eligible else None,"naive_abs":abs(actual[actual_key]-naive) if eligible else None,"eligible":eligible,"production_eligible":train_count>=3}
    for c,w in enumerate([34,18,16,23,22,28,21,20,24,40]): back.set_column(c,c,w)
    back.freeze_panes(3,0); back.autofilter(2,0,2+len(back_rows),len(bh)-1)

    ae=wb.add_worksheet("Absolute_Errors")
    ae.write(0,0,"3-Month Historical Sales Dataset — absolute errors by product and target month",title)
    ae.merge_range(1,0,1,7,"Short-history sensitivity errors only; the app requires at least three positive prior months, which this 3-month dataset cannot provide for a complete scored target. Forecasts use prior months only.",note)
    ah=["Product Name","Target Month","Actual","SES Forecast α=0.3","SES Absolute Error","Naive Forecast","Naive Absolute Error","Scored (short-history)"]
    for c,h in enumerate(ah): ae.write(2,c,h,header)
    abs_row=3
    for (key,target),br in back_rows.items():
        ex=abs_row+1; bex=br+1; ae.write(abs_row,0,profiles[key]["name"]); ae.write(abs_row,1,target)
        for col,backcol in ((2,"C"),(3,"D"),(5,"F")):
            val=back_numeric[(key,target)][{"C":"actual","D":"ses","F":"naive"}[backcol]]
            safe_write_formula(ae,abs_row,col,f'=Historical_Backtesting!{backcol}{bex}',num_fmt,float(val))
        for col,backcol,field in ((4,"E","ses_abs"),(6,"G","naive_abs")):
            val=back_numeric[(key,target)][field]
            safe_write_formula(ae,abs_row,col,f'=Historical_Backtesting!{backcol}{bex}',num_fmt,float(val) if val is not None else "")
        ae.write(abs_row,7,"Yes" if back_numeric[(key,target)]["eligible"] else "No")
        abs_row+=1
    for c,w in enumerate([34,18,16,23,22,22,22,14]): ae.set_column(c,c,w)
    ae.freeze_panes(3,0); ae.autofilter(2,0,2+len(back_rows),len(ah)-1)

    alpha=wb.add_worksheet("Alpha_Sensitivity")
    alpha.write(0,0,"3-Month Historical Sales Dataset — SES alpha sensitivity",title)
    alpha.merge_range(1,0,1,10,"Targets are synthetic August and September full months. Forecasts use prior months only. These short-history sensitivities do not meet the app's three-positive-prior-month eligibility rule. WAPE is per product then macro-averaged; unlike product units are never pooled.",note)
    alpha.write(3,0,"Macro summary (unweighted mean of product-level WAPE)",header)
    sum_headers=["Alpha","Products with WAPE","Short-history scored product-months","Macro mean product WAPE"]
    for c,h in enumerate(sum_headers): alpha.write(4,c,h,header)
    detail_start=10
    detail_headers=["Product Name","Alpha","Aug Actual","Sep Actual","Aug Forecast","Sep Forecast","Aug Abs Error","Sep Abs Error","Eligible Target Months","Product WAPE","Product MAE (source quantity units)"]
    for c,h in enumerate(detail_headers): alpha.write(detail_start-1,c,h,header)
    sensitivity={}
    for ai,a in enumerate((0.1,0.3,0.5)):
        sr=5+ai; alpha.write_number(sr,0,a,alpha_fmt)
        for key in product_keys:
            actual=monthly_actual[key]
            aug_f=actual["jul"]
            sep_f=round_two_decimal(Decimal(str(a))*actual["aug"]+Decimal(str(1-a))*aug_f)
            train_aug=actual["jul"]>0; train_sep=actual["jul"]>0 or actual["aug"]>0
            aug_err=abs(actual["aug"]-aug_f) if train_aug else None; sep_err=abs(actual["sep"]-sep_f) if train_sep else None
            eligible_errors=[e for e in (aug_err,sep_err) if e is not None]
            denominator=(actual["aug"] if train_aug else Decimal(0))+(actual["sep"] if train_sep else Decimal(0))
            wape=sum(eligible_errors,Decimal(0))/denominator if denominator>0 else None
            mae=statistics.mean([float(e) for e in eligible_errors]) if eligible_errors else None
            r=detail_start+1+len(sensitivity); rex=r+1; key_excel=monthly_row[key]+1
            alpha.write(r,0,profiles[key]["name"]); alpha.write_number(r,1,a,alpha_fmt)
            safe_write_formula(alpha,r,2,f'=Monthly_Sales_Per_Product!F{key_excel}',num_fmt,float(actual["aug"]))
            safe_write_formula(alpha,r,3,f'=Monthly_Sales_Per_Product!G{key_excel}',num_fmt,float(actual["sep"]))
            safe_write_formula(alpha,r,4,f'=Monthly_Sales_Per_Product!E{key_excel}',num_fmt,float(aug_f))
            safe_write_formula(alpha,r,5,f'=ROUND({a}*Monthly_Sales_Per_Product!F{key_excel}+{1-a}*Monthly_Sales_Per_Product!E{key_excel},2)',num_fmt,float(sep_f))
            safe_write_formula(alpha,r,6,f'=IF(Monthly_Sales_Per_Product!E{key_excel}>0,ABS(C{rex}-E{rex}),"")',num_fmt,float(aug_err) if aug_err is not None else "")
            safe_write_formula(alpha,r,7,f'=IF(SUM(Monthly_Sales_Per_Product!E{key_excel}:F{key_excel})>0,ABS(D{rex}-F{rex}),"")',num_fmt,float(sep_err) if sep_err is not None else "")
            eligible_months=int(train_aug)+int(train_sep); alpha.write_number(r,8,eligible_months,int_fmt)
            wape_denominator=f'(IF(Monthly_Sales_Per_Product!E{key_excel}>0,C{rex},0)+IF(SUM(Monthly_Sales_Per_Product!E{key_excel}:F{key_excel})>0,D{rex},0))'
            safe_write_formula(alpha,r,9,f'=IF({wape_denominator}=0,"",(G{rex}+H{rex})/{wape_denominator})',pct_fmt,float(wape) if wape is not None else "")
            safe_write_formula(alpha,r,10,f'=IF(I{rex}=0,"",(IF(Monthly_Sales_Per_Product!E{key_excel}>0,G{rex},0)+IF(SUM(Monthly_Sales_Per_Product!E{key_excel}:F{key_excel})>0,H{rex},0))/I{rex})',num_fmt,float(mae) if mae is not None else "")
            sensitivity[(a,key)]={"wape":float(wape) if wape is not None else None,"eligible_months":eligible_months}
    detail_last=detail_start+len(sensitivity)
    for ai,a in enumerate((0.1,0.3,0.5)):
        sr=5+ai; alpha_ex=sr+1
        vals=[v for (aa,_),v in sensitivity.items() if aa==a and v["wape"] is not None]
        macro=statistics.mean(v["wape"] for v in vals) if vals else None
        product_count=len(vals); observations=sum(v["eligible_months"] for v in vals)
        formula_start=detail_start+2; formula_end=detail_last+1
        safe_write_formula(alpha,sr,1,f'=SUMPRODUCT(--($B${formula_start}:$B${formula_end}=A{alpha_ex}),--ISNUMBER($J${formula_start}:$J${formula_end}))',int_fmt,product_count)
        safe_write_formula(alpha,sr,2,f'=SUMIFS($I${formula_start}:$I${formula_end},$B${formula_start}:$B${formula_end},A{alpha_ex})',int_fmt,observations)
        safe_write_formula(alpha,sr,3,f'=AVERAGEIFS($J${formula_start}:$J${formula_end},$B${formula_start}:$B${formula_end},A{alpha_ex})',pct_fmt,macro if macro is not None else "")
    for c,w in enumerate([35,12,18,18,18,18,18,18,23,20,31]): alpha.set_column(c,c,w)
    alpha.freeze_panes(detail_start,0); alpha.autofilter(detail_start-1,0,detail_last-1,len(detail_headers)-1)

    vs=wb.add_worksheet("SES_vs_Baseline")
    vs.write(0,0,"3-Month Historical Sales Dataset — SES versus previous-month baseline",title)
    vs.merge_range(1,0,1,7,"August and September are short-history synthetic sensitivities, below the app's three-positive-prior-month threshold. Metrics are per product; no cross-unit pooled MAE/WAPE is reported because physical units are absent.",note)
    vh=["Product Name","Short-History Scored Months","SES MAE (source units)","SES WAPE","Naive MAE (source units)","Naive WAPE","Unit Classification","Interpretation"]
    for c,h in enumerate(vh): vs.write(2,c,h,header)
    vs_values={}
    back_last_excel=3+len(back_rows)
    for i,key in enumerate(product_keys,start=3):
        ex=i+1; vs.write(i,0,profiles[key]["name"])
        vals=[back_numeric[(key,t)] for t in ("Aug 2026","Sep 2026")]; eligible=[x for x in vals if x["eligible"]]
        ses_err=[x["ses_abs"] for x in eligible]; naive_err=[x["naive_abs"] for x in eligible]; actuals=[x["actual"] for x in eligible]
        ses_mae=statistics.mean([float(x) for x in ses_err]) if ses_err else None
        naive_mae=statistics.mean([float(x) for x in naive_err]) if naive_err else None
        denom=sum(actuals,Decimal(0)); ses_wape=sum(ses_err,Decimal(0))/denom if denom else None; naive_wape=sum(naive_err,Decimal(0))/denom if denom else None
        vs_values[key]={"eligible":len(eligible),"ses_mae":ses_mae,"ses_wape":float(ses_wape) if ses_wape is not None else None,"naive_mae":naive_mae,"naive_wape":float(naive_wape) if naive_wape is not None else None}
        safe_write_formula(vs,i,1,f'=COUNTIFS(Historical_Backtesting!$A$4:$A${back_last_excel},A{ex},Historical_Backtesting!$J$4:$J${back_last_excel},"Yes")',int_fmt,len(eligible))
        safe_write_formula(vs,i,2,f'=IF(B{ex}=0,"",AVERAGEIFS(Historical_Backtesting!$E$4:$E${back_last_excel},Historical_Backtesting!$A$4:$A${back_last_excel},A{ex},Historical_Backtesting!$J$4:$J${back_last_excel},"Yes"))',num_fmt,ses_mae if ses_mae is not None else "")
        common=f'Historical_Backtesting!$A$4:$A${back_last_excel},A{ex},Historical_Backtesting!$J$4:$J${back_last_excel},"Yes"'
        safe_write_formula(vs,i,3,f'=IF(SUMIFS(Historical_Backtesting!$C$4:$C${back_last_excel},{common})=0,"",SUMIFS(Historical_Backtesting!$E$4:$E${back_last_excel},{common})/SUMIFS(Historical_Backtesting!$C$4:$C${back_last_excel},{common}))',pct_fmt,vs_values[key]["ses_wape"] if vs_values[key]["ses_wape"] is not None else "")
        safe_write_formula(vs,i,4,f'=IF(B{ex}=0,"",AVERAGEIFS(Historical_Backtesting!$G$4:$G${back_last_excel},Historical_Backtesting!$A$4:$A${back_last_excel},A{ex},Historical_Backtesting!$J$4:$J${back_last_excel},"Yes"))',num_fmt,naive_mae if naive_mae is not None else "")
        safe_write_formula(vs,i,5,f'=IF(SUMIFS(Historical_Backtesting!$C$4:$C${back_last_excel},{common})=0,"",SUMIFS(Historical_Backtesting!$G$4:$G${back_last_excel},{common})/SUMIFS(Historical_Backtesting!$C$4:$C${back_last_excel},{common}))',pct_fmt,vs_values[key]["naive_wape"] if vs_values[key]["naive_wape"] is not None else "")
        vs.write(i,6,"unknown — unit not supplied")
        vs.write(i,7,"Short-history sensitivity; app eligibility not met" if eligible else "Not scored: no positive training history",text_wrap)
    for c,w in enumerate([35,20,24,18,26,18,32,48]): vs.set_column(c,c,w)
    vs.freeze_panes(3,0); vs.autofilter(2,0,2+len(product_keys),len(vh)-1)

    maes=wb.add_worksheet("MAE_WAPE_Summary")
    maes.write(0,0,"3-Month Historical Sales Dataset — MAE / WAPE summary",title)
    maes.merge_range(1,0,1,8,"Simulated short-history sensitivity only. August/September targets use one/two preceding months and do not meet the app's three-positive-prior-month rule. Unit types are absent; only per-product errors are meaningful. No pooled MAE or cross-product quantity total is presented. WAPE summary is an unweighted mean of per-product WAPE ratios.",note)
    maes.write(3,0,"Macro product-level WAPE (α=0.3)",header); maes.write(3,1,"Value",header)
    eligible_ses=[x["ses_wape"] for x in vs_values.values() if x["ses_wape"] is not None]
    eligible_naive=[x["naive_wape"] for x in vs_values.values() if x["naive_wape"] is not None]
    summary_items=[("Mean product WAPE — SES α=0.3",statistics.mean(eligible_ses) if eligible_ses else None),("Mean product WAPE — previous-month baseline",statistics.mean(eligible_naive) if eligible_naive else None),("Products with valid product-level WAPE",len(eligible_ses)),("Pooled MAE across products",None),("Pooled WAPE across products",None)]
    for r,(label,value) in enumerate(summary_items,start=4):
        maes.write(r,0,label)
        if r == 4:
            safe_write_formula(maes,r,1,"=Alpha_Sensitivity!D7",pct_fmt,value if value is not None else "")
        elif r == 5:
            last_vs_excel=3+len(product_keys)
            safe_write_formula(maes,r,1,f'=AVERAGE(SES_vs_Baseline!F4:F{last_vs_excel})',pct_fmt,value if value is not None else "")
        elif r == 6:
            last_vs_excel=3+len(product_keys)
            safe_write_formula(maes,r,1,f'=COUNT(SES_vs_Baseline!D4:D{last_vs_excel})',int_fmt,value if value is not None else 0)
        else:
            maes.write(r,1,"N/A — units not classified; see per-product table")
    maes.write(10,0,"Per-product MAE/WAPE: see SES_vs_Baseline; values are in each product's recorded quantity scale.",text_wrap)
    maes.write(12,0,"Representative forecast vs actual (one product; synthetic backtest months)",header)
    chart=wb.add_chart({"type":"line"})
    chart.add_series({"name":"Actual","categories":["Step_By_Step_SES",5,0,7,0],"values":["Step_By_Step_SES",5,1,7,1],"line":{"color":"#2563EB","width":2.25},"marker":{"type":"circle","size":6}})
    chart.add_series({"name":"SES forecast (α=0.3)","categories":["Step_By_Step_SES",5,0,7,0],"values":["Step_By_Step_SES",5,2,7,2],"line":{"color":"#DC2626","width":2.25,"dash_type":"dash"},"marker":{"type":"square","size":5}})
    chart.set_title({"name":f"Forecast vs Actual — {representative[:40]}"}); chart.set_x_axis({"name":"Month","label_position":"low"}); chart.set_y_axis({"name":"Quantity (source unit not specified)","major_gridlines":{"visible":True}}); chart.set_legend({"position":"bottom"}); chart.set_size({"width":860,"height":430}); chart.set_style(13)
    maes.insert_chart("D4",chart)
    mheaders=["Product Name","Valid Test Months","SES MAE","SES WAPE","Naive MAE","Naive WAPE"]
    for c,h in enumerate(mheaders): maes.write(20,c,h,header)
    for j,key in enumerate(product_keys,start=21):
        ex=j+1; source_excel=monthly_row[key]+1; maes.write(j,0,profiles[key]["name"])
        for target_col,letter,field in ((1,"B","eligible"),(2,"C","ses_mae"),(3,"D","ses_wape"),(4,"E","naive_mae"),(5,"F","naive_wape")):
            val=vs_values[key][field]; fmt=int_fmt if target_col==1 else pct_fmt if target_col in (3,5) else num_fmt
            safe_write_formula(maes,j,target_col,f'=SES_vs_Baseline!{letter}{source_excel}',fmt,val if val is not None else "")
    for c,w in enumerate([36,20,20,18,20,18,18,18]): maes.set_column(c,c,w)
    maes.freeze_panes(21,0); maes.autofilter(20,0,20+len(product_keys),len(mheaders)-1)

    required_sheets=["Historical_Sales_Data","Monthly_Sales_Per_Product","Step_By_Step_SES","Alpha_Sensitivity","Historical_Backtesting","SES_vs_Baseline","Absolute_Errors","MAE_WAPE_Summary"]
    worksheet_names=[ws.name for ws in wb.worksheets_objs]
    if set(worksheet_names) != set(required_sheets):
        wb.close(); raise AssertionError(f"Unexpected evaluation workbook sheets: {worksheet_names}")
    wb.worksheets_objs.sort(key=lambda ws: required_sheets.index(ws.name))
    if [ws.name for ws in wb.worksheets_objs] != required_sheets:
        wb.close(); raise AssertionError("Evaluation workbook worksheet order is incorrect")
    wb.close()

    macro_alpha={}
    for a in (0.1,0.3,0.5):
        vals=[v["wape"] for (aa,_),v in sensitivity.items() if aa==a and v["wape"] is not None]
        macro_alpha[str(a)]=statistics.mean(vals) if vals else None
    export_forecast_chart(chart_path, representative, [label for label, _ in labels[:3]], actual_sequence[:3], forecast_sequence[:3])
    return {"representative_product":representative,"products":len(product_keys),"short_history_scored_products":sum(v["ses_wape"] is not None for v in vs_values.values()),"short_history_scored_targets":sum(1 for x in back_numeric.values() if x["eligible"]),"production_threshold_eligible_targets":sum(1 for x in back_numeric.values() if x["production_eligible"]),"backtest_rows":len(back_rows),"macro_wape_alpha_0_1_0_3_0_5":macro_alpha,"ses_vs_naive_wape_macro":{"ses":statistics.mean(eligible_ses) if eligible_ses else None,"naive":statistics.mean(eligible_naive) if eligible_naive else None},"chart_png_path":str(chart_path)}


def export_forecast_chart(path: Path, product: str, labels: list[str], actual: list[Decimal], forecast: list[Decimal]) -> None:
    if path.exists():
        raise FileExistsError(f"Refusing to overwrite existing chart: {path}; choose another path or remove it first.")
    path.parent.mkdir(parents=True, exist_ok=True)
    try:
        image_module: Any = import_module("PIL.Image")
        draw_module: Any = import_module("PIL.ImageDraw")
        font_module: Any = import_module("PIL.ImageFont")
    except ModuleNotFoundError as exc:
        raise SystemExit("Chart PNG export requires Pillow in the active Python environment.") from exc
    width, height = 1280, 720
    image = image_module.new("RGB", (width, height), "white")
    draw = draw_module.Draw(image)
    try:
        font_path = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
        title_font = font_module.truetype(font_path, 30)
        body_font = font_module.truetype(font_path, 19)
        small_font = font_module.truetype(font_path, 15)
    except OSError:
        title_font = body_font = small_font = font_module.load_default()
    draw.text((72, 35), "Forecast vs Actual — 3-Month Historical Sales Dataset", fill="#172033", font=title_font)
    draw.text((72, 83), product[:70], fill="#475569", font=body_font)
    left, top, right, bottom = 130, 155, 1190, 555
    numeric = [float(v) for v in actual] + [float(v) for v in forecast if v is not None]
    ceiling = max(numeric, default=1.0)
    ceiling = max(1.0, math.ceil(ceiling * 1.12))
    for tick in range(6):
        y = bottom - (bottom - top) * tick / 5
        value = ceiling * tick / 5
        draw.line((left, y, right, y), fill="#E2E8F0", width=1)
        draw.text((left - 60, y - 9), f"{value:.0f}", fill="#64748B", font=small_font)
    draw.line((left, top, left, bottom), fill="#64748B", width=2)
    draw.line((left, bottom, right, bottom), fill="#64748B", width=2)
    xs = [left + (right - left) * i / max(1, len(labels) - 1) for i in range(len(labels))]
    def y_for(value: Decimal) -> float:
        return bottom - (bottom - top) * float(value) / ceiling
    actual_points = [(xs[i], y_for(actual[i])) for i in range(len(labels))]
    forecast_points = []
    for i, value in enumerate(forecast[:len(labels)]):
        if value is not None:
            forecast_points.append((xs[i], y_for(value)))
    draw.line(actual_points, fill="#2563EB", width=5)
    for x, y in actual_points:
        draw.ellipse((x - 7, y - 7, x + 7, y + 7), fill="#2563EB")
    if len(forecast_points) > 1:
        draw.line(forecast_points, fill="#DC2626", width=4)
    for x, y in forecast_points:
        draw.rectangle((x - 6, y - 6, x + 6, y + 6), fill="#DC2626")
    for i, label in enumerate(labels):
        draw.text((xs[i] - 48, bottom + 20), label, fill="#334155", font=small_font)
    draw.line((820, 610, 870, 610), fill="#2563EB", width=5)
    draw.text((880, 598), "Actual", fill="#334155", font=small_font)
    draw.line((980, 610, 1030, 610), fill="#DC2626", width=4)
    draw.text((1040, 598), "SES forecast α=0.3", fill="#334155", font=small_font)
    draw.text((72, 660), "July–September 2026 values are simulated from the supplied workbook; not observed transactions.", fill="#7F1D1D", font=small_font)
    image.save(path, format="PNG", optimize=False)


def main() -> None:
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source",type=Path,required=True,help="User-supplied .xlsm source workbook; read-only.")
    parser.add_argument("--output-dir",type=Path,default=Path("manuscript-evidence"))
    parser.add_argument("--chart-output",type=Path,help="Optional forecast chart PNG path; defaults to ../screenshots/02_forecast_vs_actual_chart.png.")
    args=parser.parse_args()
    observed,profiles,metadata=read_source(args.source)
    synthetic=simulate(observed,profiles)
    records=synthetic
    dataset_path=args.output_dir/"01_glassram_historical_sales.xlsx"
    eval_path=args.output_dir/"02_SES_Forecasting_Evaluation.xlsx"
    chart_path=args.chart_output or args.output_dir.parent/"screenshots"/"02_forecast_vs_actual_chart.png"
    write_dataset(dataset_path,records,profiles,metadata,synthetic)
    ses=run_ses_eval(eval_path,records,profiles,chart_path)
    source_qty=[float(p["source_total"]) for p in profiles.values()]
    synthetic_totals=Counter()
    for row in synthetic: synthetic_totals[norm(row["product"])] += row["quantity"]
    tier_metrics={}
    for tier in ("low","moderate","high"):
        members=[k for k,p in profiles.items() if p["demand_tier"]==tier]
        tier_metrics[tier]={"products":len(members),"source_quantity":round(sum(float(profiles[k]["source_total"]) for k in members),2),"simulated_quantity":round(sum(float(synthetic_totals[k]) for k in members),2)}
    summary={**metadata,"observed_reference_daily_product_records":len(observed),"simulated_backfill_records":len(synthetic),"three_month_dataset_record_count":len(records),"three_month_dataset_activity_start":str(min(r["date"] for r in records)),"three_month_dataset_activity_end":str(max(r["date"] for r in records)),"three_month_dataset_coverage_start":"2026-07-01","three_month_dataset_coverage_end":"2026-09-30","three_month_dataset_calendar_months":3,"three_month_dataset_distinct_products":len({norm(r["product"]) for r in records}),"three_month_dataset_sunday_rows":sum(r["date"].weekday()==6 for r in records),"simulated_whole_quantity_rows":sum(r["quantity"]==r["quantity"].to_integral_value() for r in synthetic),"source_to_simulated_product_rank_correlation":rank_correlation(source_qty,[float(synthetic_totals[k]) for k in profiles]),"tier_quantity_totals":tier_metrics,"ses":ses,"dataset_path":str(dataset_path),"ses_workbook_path":str(eval_path)}
    print(json.dumps(summary,ensure_ascii=False,indent=2,default=str))

if __name__=="__main__":
    main()
