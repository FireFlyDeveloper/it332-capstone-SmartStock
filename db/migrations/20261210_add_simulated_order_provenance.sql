-- Mark synthetic/demo orders explicitly so historical analytics can exclude them.
-- Existing rows are retained as non-simulated; classify legacy demo rows only
-- when their provenance is independently verified.
ALTER TABLE orders
    ADD COLUMN IF NOT EXISTS is_simulated BOOLEAN NOT NULL DEFAULT FALSE;
