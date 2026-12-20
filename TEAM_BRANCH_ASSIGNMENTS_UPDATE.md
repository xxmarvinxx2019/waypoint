# Team branch assignments

## Included
- Team member creation now requires at least one active branch selection.
- New and reactivated memberships receive the selected branch assignments.
- The Team table displays each member's assigned branches.
- Existing members can update their branch assignments from the Team table.
- The API validates that selected branches belong to the current business and are active.
- Migration `20261222_waypoint_member_branch_assignments.sql` creates `business_membership_branches` and backfills existing active non-owner members to all active branches to preserve current access.
- Owner memberships remain unrestricted and are not managed through branch assignment.

## Apply the migration
Run `supabase/migrations/20261222_waypoint_member_branch_assignments.sql` in the Supabase SQL Editor after the existing Waypoint migrations and before deploying this code.

## Important rollout note
This change adds persistent branch assignment management. It does not by itself guarantee that every operational API and database policy enforces those assignments. Before treating branch access as a security boundary, branch-scope checks must also be applied consistently to POS, inventory, purchasing/receiving, expenses, reporting, imports, and notifications. The owner retains consolidated access. Do not represent the assignment UI alone as complete branch-level data isolation.
