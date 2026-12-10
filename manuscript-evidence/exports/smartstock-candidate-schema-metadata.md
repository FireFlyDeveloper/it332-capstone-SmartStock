# Candidate PostgreSQL schema snapshot

- **Captured:** 2026-12-10 08:10:43 UTC
- **Artifact:** [`smartstock-candidate-schema.sql`](smartstock-candidate-schema.sql)
- **SHA-256:** `a57e2c220222eae46b22479807e68b91b4d7cf23c048c36da5ea5f9e13f9e16c`

## Source and scope

This is a read-only schema snapshot from the local **candidate** stack, not a verified production or Glassram database. The backend container `it332-capstone-smartstock-candidate-backend-1` and database container `it332-capstone-smartstock-candidate-database-1` are in Compose project `it332-capstone-smartstock-candidate`. The backend's configured database target resolves to host `database`, port `5432`, database `smartstock`; the database container is attached to volume `smartstock-candidate-postgres-data`. The separate `smartstock-pipeline` database was not queried or modified.

The PostgreSQL server and `pg_dump` versions reported by the dump are 16.15. Catalog counts (excluding system schemas) at capture time:

- Tables: **39**
- Columns: **559**
- Primary-key constraints: **39**
- Foreign-key constraints: **53**

The SQL file was generated with `pg_dump --schema-only --no-owner --no-privileges --no-comments`. It contains schema DDL and database objects, not application table rows. A scan found zero top-level `COPY ... FROM stdin` or `INSERT INTO` data statements. Function definitions may themselves contain SQL statements; these are schema code, not exported row data.

## Verification boundary

This verifies the candidate database's catalog at the capture time only. It does not establish that the candidate is deployed to Glassram, contains authentic client data, or matches a production schema. Accordingly, this artifact is not used as evidence for client opening stock, historical sales, procurement, or deployment utilization. Obtain the authorized production target/schema before presenting it as the client system's schema export.
