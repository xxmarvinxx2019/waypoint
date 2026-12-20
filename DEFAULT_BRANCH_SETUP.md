# Default branch provisioning

Waypoint now provisions an active **Main Branch** automatically for every new business workspace. Existing workspaces without an active branch are repaired by the migration.

## Apply once

Run `supabase/migrations/20261214_waypoint_default_branch_provisioning.sql` in the Supabase SQL Editor after the existing Waypoint schema and daily-operations migrations.

No change to the onboarding form is required: the database trigger creates the branch in the same transaction as the business record. The migration also backfills existing businesses that have no active branch.

## Expected behavior

- New business workspace: receives an active `Main Branch` automatically.
- Existing workspace with no active branch: receives an active `Main Branch` when the migration runs.
- Existing workspace with an active branch: left unchanged.
- Product creation, opening stock, POS checkout and purchasing can resolve the default active branch without asking the owner to create one first.
- Additional branches remain available for businesses that expand.

The default branch is an operational starting point, not a restriction to single-location businesses.
