# SES Evaluation — 3-Month Historical Sales Dataset

**Recorded:** 2026-12-11

**Dataset:** 3-Month Historical Sales Dataset

**Coverage:** 2026-07-01 through 2026-09-30; 5,787 daily product records across 249 products; zero Sunday records.

## Provenance and interpretation

The evaluation uses only the July–September rows in the generated dataset workbook. The records are deterministic simulations based on the product, pricing, and volume patterns in the supplied workbook attachment; they are not authentic client transactions. The expected repository source path was absent, and the attachment’s original provenance was not independently authenticated. The workbook keeps the provenance marker on each row and does not infer SKUs, physical units, acquisition cost, or inventory stock. See `01_authentic_dataset_audit.md` for the complete source audit and database seed/readback.

The evaluation is a reproducible calculation demonstration. It is not evidence of realized Glassram forecasting performance or a validated production alpha choice.

## Forecasting results

The macro WAPE values below are the unweighted mean of per-product WAPE ratios over the eligible synthetic target rows for each alpha. They are not pooled across products or units.

| Alpha | Products with valid WAPE | Scored target rows | Macro mean product WAPE |
|---:|---:|---:|---:|
| 0.1 | 244 | 481 | 0.6223165052431048 |
| 0.3 | 244 | 481 | 0.5876555259657407 |
| 0.5 | 244 | 481 | 0.565106942536902 |

On the common SES-versus-previous-month target set, macro mean product WAPE was `0.5876555259657407` for SES at α=0.3 and `0.5906367647569475` for the previous-month baseline. This small difference applies only to this simulated evaluation window and does not establish general model superiority.

The workbook contains 498 rolling-backtest rows, 481 short-history scored targets, and zero targets meeting the application’s production rule of at least three positive prior sales months. Forecasts remain unavailable where the history threshold is unmet; no unavailable forecast was converted to zero.

## Workbook structure and formula audit

`manuscript-evidence/02_SES_Forecasting_Evaluation.xlsx` contains the eight requested formula-driven sheets in order:

| Sheet | Formula cells |
|---|---:|
| `Historical_Sales_Data` | 5,787 |
| `Monthly_Sales_Per_Product` | 747 |
| `Step_By_Step_SES` | 9 |
| `Alpha_Sensitivity` | 5,985 |
| `Historical_Backtesting` | 2,988 |
| `SES_vs_Baseline` | 1,245 |
| `Absolute_Errors` | 2,490 |
| `MAE_WAPE_Summary` | 1,248 |

`MAE_WAPE_Summary` contains the embedded Forecast vs. Actual chart. The chart was also exported to `manuscript-evidence/screenshots/02_forecast_vs_actual_chart.png`.

The formula cells are dynamic Excel formulas and are set for recalculation when opened in a spreadsheet application. `openpyxl` verifies formula strings and workbook structure but does not calculate formulas. Formula text and cached error values were scanned for `#REF!`, `#DIV/0!`, and `#VALUE!`; no matches were found. A spreadsheet-engine recalculation remains unverified because the local LibreOffice installation previously failed to load a separate minimal workbook as well as the earlier workbook.

## Implementation and limits

- The generator and SES evaluation use the same 5,787 rows, 249 products, and July–September 2026 window.
- The SES recurrence initializes the first level from the first observation; α=0.3 is the application default. The evaluation includes α=0.1, 0.3, and 0.5 sensitivity runs plus a previous-month actual baseline.
- The generated dataset is stored in the isolated `smartstock_evidence` schema. The application analytics and Insights paths still read the application’s regular product/order/movement stores, not this evidence schema.
- The database seed does not establish that the source attachment is an authorized original, that quantities map to physical units, or that current stock is historical opening stock.
- The workbook’s calculated scenario results must not be presented as authentic client data, realized sales, procurement costs, or DeepSeek output.
