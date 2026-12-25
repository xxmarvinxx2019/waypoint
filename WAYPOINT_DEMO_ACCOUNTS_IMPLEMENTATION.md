# Waypoint Demo Accounts implementation

## Included
- Additive Supabase migration `supabase/migrations/20261228_waypoint_demo_accounts.sql`.
- Dedicated admin Demo Accounts page with server-backed search, status filtering, pagination, issue, extend and revoke actions.
- Admin-only server routes for demo provisioning and management.
- Dedicated `businesses.is_demo` and `businesses.demo_expires_at` markers, plus `profiles.account_type` classification.
- Demo account records linked to Auth users, workspaces and optional demo requests.
- Demo workspaces receive their own Owner/Admin/Manager/Staff roles and default branch through the existing branch-provisioning trigger. They do not receive a subscription.
- Demo businesses and users are excluded from paid Businesses/Users admin listings and overview counts; demo revenue is never added to the verified revenue ledger.
- Middleware bypasses paid-subscription checks only for a marked demo workspace and blocks dashboard/workspace API access after demo expiry.
- Dedicated demo-expired page.
- Waypoint mark configured as browser favicon, shortcut icon and Apple icon.
- Payment Verification now supports search and server-side pagination.

## Apply before testing
1. Back up the Supabase project.
2. Apply `supabase/migrations/20261228_waypoint_demo_accounts.sql` in Supabase SQL Editor or through the project's migration workflow.
3. Confirm the existing server-only `SUPABASE_SECRET_KEY` (or `SUPABASE_SERVICE_ROLE_KEY`) and EmailJS variables are configured. No new environment variables are introduced.
4. Run `npm ci`, then `npm run build` locally. Do not deploy until the build passes.
5. Sign in as platform admin and open Admin > Demo Accounts. Create a test demo using an email not already registered in Supabase Auth.
6. Verify the email, login, separate workspace, branch, and expiry enforcement. Extend/revoke and verify access again.

## Important implementation boundaries
- Demo workspaces are created separately and marked non-billable. This update does not copy production customer data or seed full sample sales/inventory/expense records; populate the demo workspace with a curated sample dataset before inviting external prospects.
- Expiry is enforced in Next.js middleware for `/dashboard` and `/api/workspace` routes. Confirm every future workspace API route remains under `/api/workspace` or receives equivalent demo-expiry authorization.
- Converting a demo to a paid customer is intentionally not automated in this first migration. Do not simply clear `is_demo`; conversion should be a controlled transaction that adds the correct paid subscription and records payment.
- Demo credentials are sent through the existing account activation EmailJS template and use its current variables.
