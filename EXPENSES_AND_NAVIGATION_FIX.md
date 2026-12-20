# Expenses visibility and workspace navigation update

## Included
- Adds an explicit full-screen loading state when a user navigates between workspace pages.
- Removes the old blur/scale entrance animation that could make navigation feel like an extra delay.
- Adds a route-level loading skeleton for slow dashboard page renders.
- Adds loading skeleton rows, visible API errors, and a retry action to Expenses/Customers/Suppliers record tables.
- Makes the records API return database errors instead of silently presenting an empty table.
- Adds a compatibility retry for expense reads when an older database does not yet have the `status` column.
- Adds an idempotent migration to ensure `expenses.status` and `expenses.updated_at` exist and are indexed.

## Database migration
Run `supabase/migrations/20261215_waypoint_expense_status_safety.sql` in Supabase SQL Editor. This is an incremental migration; do not rerun the original full schema.

## Notes
The change does not delete or rewrite existing expense records. Existing rows receive the `active` default when the status column is first added.
