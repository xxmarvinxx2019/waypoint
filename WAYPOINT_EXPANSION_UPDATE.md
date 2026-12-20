# Waypoint branch + staffing expansion update

## Included in this update

- Owner-facing Business expansion page, linked from Team & branches and the workspace navigation.
- Entitlement summary for active branches and active workspace memberships.
- Annual add-on choices:
  - Additional branch: PHP 300
  - Additional staff account: PHP 150
  - Branch Starter: 1 branch + 3 staff — PHP 599
  - Branch Growth: 1 branch + 5 staff — PHP 799
  - Branch Plus: 2 branches + 6 staff — PHP 1,099
- Owner-only purchase request submission with GCash, Maya, or bank transfer reference.
- Pending requests do not grant access. Platform admin can review requests in Admin > Expansion requests.
- Admin approval activates the purchased branch/staff quantities and aligns expiry to the current subscription end date.
- Database triggers enforce the 3-branch and 3-active-user base allowances, plus verified active add-ons, on branch activation/creation and membership activation/creation. This protects against bypassing the UI/API.
- Deactivated branches and memberships stop consuming active entitlements. Historical business records are not deleted.
- Add-on entitlements expire with the main subscription; they do not extend the subscription.

## Required Supabase migration

Apply `supabase/migrations/20261223_waypoint_expansion_entitlements.sql` to the same Supabase project before deploying this application update. The migration creates the add-on ledger, owner-scoped read policy, entitlement RPC, and database enforcement triggers.

## Payment operations

1. Customer Owner submits an expansion request and supplies the payment method/reference.
2. Platform administrator opens Admin > Expansion requests and verifies the payment outside the app against the configured receiving account.
3. Approve only after funds are confirmed. Approval activates entitlements through the main subscription's current end date. Reject requests that cannot be verified.
4. The customer can see request status in Business expansion.

The current flow records payment references; it does not automatically collect payments or connect to GCash/Maya/bank APIs.

## Important scope notes

- Staff seats are company-wide entitlements and may be assigned to any active branch; they are not locked to the branch purchased in a bundle.
- The branch and user limits are enforced at the database write boundary. This migration does not complete branch-context filtering for sales, inventory, purchasing, expenses, or analytics; those operational module integrations remain a separate required workstream.
- Existing workspaces already above the new base allowance are not automatically deactivated. New branch/user activations are blocked until their active counts are within the entitlement limit or a verified add-on is applied.
- Run the full Next.js build and test the migration against a staging Supabase project before production deployment. A live Supabase environment was not available in this workspace.
