BEGIN;

ALTER TABLE products
  ADD COLUMN IF NOT EXISTS unit_kind VARCHAR(12);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'products_unit_kind_check'
      AND conrelid = 'products'::regclass
  ) THEN
    ALTER TABLE products
      ADD CONSTRAINT products_unit_kind_check
      CHECK (unit_kind IS NULL OR unit_kind IN ('discrete', 'continuous'));
  END IF;
END $$;

-- Only the six standard Inventory editor labels have an approved default.
-- Nonstandard and legacy labels remain NULL until a user explicitly maps them.
UPDATE products
SET unit_kind = CASE LOWER(BTRIM(unit))
  WHEN 'pcs' THEN 'discrete'
  WHEN 'unit' THEN 'discrete'
  WHEN 'sheet' THEN 'discrete'
  WHEN 'sqm' THEN 'continuous'
  WHEN 'meter' THEN 'continuous'
  WHEN 'length' THEN 'continuous'
END
WHERE unit_kind IS NULL
  AND LOWER(BTRIM(unit)) IN ('pcs', 'unit', 'sheet', 'sqm', 'meter', 'length');

COMMIT;
