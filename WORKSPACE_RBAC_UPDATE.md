# Waypoint workspace RBAC baseline

Apply `supabase/migrations/20261217_waypoint_workspace_rbac_baseline.sql` after the existing Waypoint schema and migrations.

## Default access model

- **Owner**: unrestricted access. Owner is the only role that receives every permission, including sensitive billing/ownership permissions.
- **Administrator**: broad workspace administration and operations, excluding subscription/billing, ownership transfer, and platform administration permissions.
- **Manager**: operational permissions only. No team, role, branch, billing, or integration administration.
- **Staff**: sales/POS and read access to the minimum catalog/customer information where those permission keys exist in the existing permission catalogue.

The migration intentionally reuses the existing `permissions` catalogue and does not create a parallel permission system.

## Application enforcement added

- Workspace navigation is filtered by the member's assigned role permissions.
- Shared server-side permission checks are available in `src/lib/workspace/access.ts`.
- Record, operations, manual-entry, import, and POS API routes now perform permission checks in addition to relying on database RLS/RPC checks.
- Team management is restricted to Owner and Administrator.
- Team members can have their role changed and their workspace access deactivated/reactivated from Team & Branches.
- The Owner role cannot be assigned through the team-management flow, changed, or deactivated by this interface.

## Important limitations

This is the first RBAC enforcement pass, not a claim that every application page and every database table has been independently audited. Branch-level membership scoping and a UI for custom per-permission Administrator configuration remain follow-up work. Review the permission keys already present in `public.permissions` before applying the migration; the role mapping only grants keys that exist in that catalogue.
