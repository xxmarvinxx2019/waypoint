# Team & Branch Management

The `/dashboard/team` route is now an interactive management workspace rather than a read-only generic table.

## Team members
- Workspace owners, administrators and managers can create team accounts directly; no invitation email is sent.
- New accounts receive a generated temporary password and must change it on first login.
- Existing Waypoint accounts can be added to this workspace without resetting their existing password.
- Roles are loaded from the current business's `roles` table; the owner role is not assignable to additional users.
- All operations are scoped to the signed-in user's active business workspace.

## Branches
- List, create, edit, activate and deactivate branches.
- The last active branch cannot be deactivated.
- Branches are created as active by default.
- Branch code uniqueness and other database constraints are enforced by PostgreSQL.

## Server configuration
The account-creation action uses `SUPABASE_SECRET_KEY` or `SUPABASE_SERVICE_ROLE_KEY` on the server only. Add it to the server environment if it is not already configured. Never expose this key through a `NEXT_PUBLIC_` variable or send it to the browser.

No new database migration is required. This uses the existing `branches`, `business_memberships`, `roles`, and `profiles` schema. Verify role permissions and RLS policies in the Supabase project before production rollout.
