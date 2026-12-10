# 08 — Deployment and development-history evidence

**Recorded:** 2026-12-10

**Evidence boundary:** Local Git history and source-level verification only. This document does not certify a deployed version, production environment, client utilization, or individual contribution statement.

## Local implementation history

The verified checkout is `/root/tmp/it332-capstone-SmartStock`, branch `feat/analytics-sold-listed-price`. The most recent application/test checkpoint is `8601a9fe23d38b7aeec286895c453cdc5514ab02`; subsequent repository commits documented here are evidence-only. No production application code changed in `8601a9f`.

| Commit | Recorded subject | Scope represented by commit subject/history |
|---|---|---|
| `a8ae9fc` | Exclude simulated orders from analytics and forecasts | Adds explicit simulated-order metadata/exclusion to relevant analytics and forecast paths. |
| `540535f` | Secure public tracking references and redact PII | Uses random references for newly created public orders and removes recipient/address fields from public tracking output. |
| `5ff224b` | Clarify reference-price procurement estimates | Adds reference-price labels and procurement/acquisition disclosure behavior. |
| `0f6477f` | Expose configured AI model identifier | Returns/displays the configured model string; this is not provider authentication. |
| `f36f9eb` | Show current availability beside product movement | Adds current stock and reorder-status context beside movement speed. |
| `d75aa69` | Keep low-stock status when forecasts lack history | Keeps low-stock policy assessment independent of forecast eligibility. |
| `b2c1a3b` | Define SES initialization and discrete forecast rounding | Documents deterministic SES initialization and display rounding for discrete units. |
| `d6710d6` | Add forecast accuracy chart and baseline metrics | Adds rolling SES-versus-previous-month comparison and chart fields. |
| `366f9e6` | Update SmartStock evidence and remaining gaps | Updates provenance/gap records and adds sanitized local UI crops. |
| `d30bbab` | Record synthetic analytics performance samples | Adds in-process synthetic benchmarks; these are not AI-provider timings. |
| `1bebf47` | Hide low-signal AI confidence badge | Removes the confidence badge from the Analytics UI while retaining API compatibility. |
| `2717329` | Debounce AI insight refreshes on date changes | Adds a trailing 500 ms refresh debounce on date-range edits only. |
| `4bc0dd2` | Document AI insight cache refresh evidence | Records the existing data-aware cache behavior and manual-refresh limitation. |
| `b4c8bf7` | Test and document AI error-state handling | Adds a source-contract regression for the accessible AI error state and updates evidence counts. |
| `080c369` | Refresh SmartStock evidence commit history | Reconciles the traceability index and source-history note to the validated application/test snapshot. |
| `a95f9e3` | Specify remaining SmartStock screenshot steps | Adds exact guarded manual steps for uncompleted AI failure, before/after, and deployed-configuration screenshots. |
| `2af4273` | Add candidate database schema evidence | Adds a schema-only export explicitly scoped to the local candidate database. |
| `abeb772` | Document SmartStock evidence and remaining gaps | Adds evidence index and provenance/limitation documentation. |
| `233e35c` | Add AI provenance and test evidence bundle | Adds source-level prompt/config excerpts and explicit no-execution status records. |
| `8eb5c0c` | Document forecast history and low-stock policy | Records the forecast-eligibility and low-stock behavior evidence. |
| `e08fb68` | Clarify validated SmartStock source snapshot | Reconciles application/test snapshot and later evidence-only commit history. |
| `8601a9f` | Strengthen SES validation and unit display tests | Adds order/monthly-history backtest parity, PostgreSQL query-window assertions, standard-unit display tests, and supporting evidence; no production logic change. |

## Git-recorded author counts

`git shortlog -sn --all` captured at HEAD `8601a9fe23d38b7aeec286895c453cdc5514ab02` on December 10, 2026 returned these author-label counts (later documentation-only commits are outside this snapshot):

| Git author label | Commits |
|---|---:|
| Kim Eduard Saludes | 206 |
| FireFlyDeveloper | 31 |
| Hazel | 8 |
| Luraine Villaranda | 8 |
| Kim | 6 |

These are exact author labels recorded in Git metadata. Similar labels (`Kim` and `Kim Eduard Saludes`) are not merged or assumed to identify the same person. Commit counts do not independently establish individual contribution; approved project contribution records are still required.

These entries are repository commit records, not independent testimony about who performed each activity. Individual contribution attribution for the manuscript should be confirmed by the project team using its approved contribution records.

## Deployment and client utilization

No push or deployment was performed for this evidence task. No production deployment SHA, deployed asset-to-commit match, active production configuration, or client account/session was verified. The local candidate database schema and local UI screenshots documented elsewhere are not proof of production deployment or Glassram usage. No client-created sales, inventory, payment, delivery, or report records were authenticated for this review.

The working tree contained numerous modified, deleted, and untracked files at the time of inspection. This report attributes only the listed commits in local Git history; it does not treat uncommitted changes as a reviewed release or assign them to an individual contributor.

## Current source-level validation

On December 10, 2026, the current working tree passed the backend full suite (**49 files, 272 tests**) and frontend full suite (**17 files, 51 tests**). Other uncommitted working-tree edits were present, so these results are not commit-isolated. The backend TypeScript build and frontend production build also passed. The frontend build reported the existing advisory for a minified chunk larger than 500 kB. These checks validate local code and test fixtures only; mocked provider/database tests do not establish production behavior, client acceptance, or actual provider response times.

## Evidence still required

- Authorized deployment record identifying the deployed commit and configuration, plus a verified deployed-asset/source match.
- Client-confirmed system-use records or sanitized, authorized examples of genuine client transactions and reports.
- Project-approved individual contribution statements or other contribution records.
- Client-provided functional-test records and PT-001–PT-019 measurements/conditions, as listed in `GAPS_AND_LIMITATIONS.md`.

Until those records are supplied and verified, deployment, actual system utilization, and individual contribution claims remain **Needs Manual Input**.
