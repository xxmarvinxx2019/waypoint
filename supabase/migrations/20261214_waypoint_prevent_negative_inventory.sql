-- Waypoint inventory safety guard.
-- Prevents any application path from writing a negative on-hand quantity.
-- NOT VALID avoids blocking deployment if historical data already contains negatives;
-- PostgreSQL still enforces the constraint for every new or updated row.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'inventory_records_quantity_nonnegative_check'
      AND conrelid = 'public.inventory_records'::regclass
  ) THEN
    ALTER TABLE public.inventory_records
      ADD CONSTRAINT inventory_records_quantity_nonnegative_check
      CHECK (quantity_on_hand >= 0) NOT VALID;
  END IF;
END $$;

-- Review any historical negative balances before validating the constraint:
-- SELECT id, business_id, branch_id, product_id, quantity_on_hand
-- FROM public.inventory_records
-- WHERE quantity_on_hand < 0;
-- After correcting any historical rows, run:
-- ALTER TABLE public.inventory_records
-- VALIDATE CONSTRAINT inventory_records_quantity_nonnegative_check;
