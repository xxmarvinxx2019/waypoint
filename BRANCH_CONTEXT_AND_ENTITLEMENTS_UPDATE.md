# Waypoint branch context and entitlement enforcement update

## Application changes

- Added a persistent branch selector to the workspace header. The selected branch is stored in a secure, HTTP-only cookie and is validated against the signed-in membership's active branch assignments.
- The Overview and Business Intelligence dashboards now use the selected branch or consolidate only branches available to the current membership.
- Branch-specific sales, inventory, expenses, POS checkout, product creation, stock movements, purchasing, manual entry, and CSV/XLSX imports use the selected/authorized branch.
- Expenses now receive a `branch_id` for new records. Existing expenses remain unassigned (`branch_id IS NULL`) and continue to appear in the consolidated workspace view; they are not falsely attributed to a branch.
- Team Management now displays active member-seat and branch-slot usage, remaining capacity, and expansion links. Add-member and add-branch actions are disabled when their respective entitlements are exhausted.
- Team APIs explicitly check the entitlement RPC before provisioning new members or creating branches. Existing PostgreSQL entitlement triggers remain the final concurrency-safe safeguard.
- Added restrictive RLS policies for branch-scoped operational records and child records. These policies are ANDed with existing workspace and permission policies.

## Database migration

Apply `supabase/migrations/20261224_waypoint_branch_scope_enforcement.sql` after the existing Waypoint migrations, including:

1. `20261222_waypoint_member_branch_assignments.sql`
2. `20261223_waypoint_expansion_entitlements.sql`
3. The existing daily operations and complete operations migrations

The new migration:
- Defines `public.can_access_branch` using active workspace membership, Owner status, and branch assignments.
- Backfills legacy inventory rows that have no branch to the earliest active branch in the workspace. Legacy sales remain unassigned and are shown only in consolidated reporting; new sales require an authorized branch.
- Adds nullable `expenses.branch_id` and an index. Historical expenses remain workspace-level.
- Adds restrictive branch-scope policies for sales, inventory, purchasing, adjustments, and their child/receipt records.
- Adds branch-specific RPCs used by the updated application for product creation, stock movements, and purchase-order creation.

## Operational notes

- The Owner can switch between all active branches and an individual branch.
- Non-owner users can select only branches assigned to their membership.
- Existing non-owner assignments are backfilled by the previous branch-assignment migration. Newly created branches must be assigned to team members through Team & Branches before those members can operate in them.
- Expense records created before this migration remain unassigned and are included in consolidated reporting only. New expense records and imports are assigned to the active branch.
- The migration is additive and does not replace the existing Waypoint schema or expansion-entitlement migration.
