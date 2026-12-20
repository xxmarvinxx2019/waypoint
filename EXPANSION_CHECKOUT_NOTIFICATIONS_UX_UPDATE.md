# Waypoint expansion checkout UX and notifications update

## What changed

- Moved the selected package checkout directly below the add-on bundle cards in the same panel. Selecting a package now reveals the order summary and payment form immediately and smoothly scrolls the checkout into view.
- Added a dedicated **Successfully activated add-ons** section. It lists each approved purchase, additional branch quantity, additional staff seats, activation date, price, and expiry date. Pending and rejected purchases remain visible in purchase history with explicit statuses.
- On submission, the workspace Owner receives a durable in-app notification that payment was submitted and is awaiting verification.
- When an administrator approves or rejects an add-on, the workspace Owner receives a durable in-app notification. Approval notification confirms the branch and staff capacity granted; rejection notification includes the administrator's note when provided.
- New pending add-on submissions create durable platform-admin notifications using the existing `platform_admin_notifications` table and existing private Realtime broadcast. Existing pending requests are backfilled by the migration.
- The existing admin notification bell routes add-on notifications to `/admin/expansion` and existing landing-page payment notifications to `/admin/payments`.
- Existing payment methods and private receipt storage are reused. No duplicate payment-method settings were added.

## Database migration

Apply `supabase/migrations/20261226_waypoint_expansion_notifications.sql` after `20261225_waypoint_expansion_checkout.sql` and the existing platform-admin/workspace notification migrations (`20261220_waypoint_realtime_platform_admin_notifications.sql` and `20261221_waypoint_workspace_realtime_notifications.sql`).

The migration adds a nullable expansion-request reference to `platform_admin_notifications`, backfills existing pending expansion requests, and installs an idempotent trigger for future submissions. Customer status notifications are written by the existing expansion API routes into the existing `notifications` table, which is already wired to private workspace Realtime broadcasts.

## Validation

- TypeScript/TSX syntax transpilation passed for the four modified application files.
- SQL was reviewed for idempotent DDL and existing notification-table reuse, but has not been executed against the live Supabase database.
- Full Next.js production build and live Realtime delivery have not been run in this environment.

## Manual verification checklist

1. Apply the migration.
2. As a workspace Owner, open `/dashboard/expansion` and choose a package. Confirm the checkout panel appears directly beneath the packages and scrolls into view.
3. Submit a test payment. Confirm the admin bell shows a new add-on payment notification and links to `/admin/expansion`.
4. Confirm the workspace Owner receives an in-app notification that the payment is awaiting verification.
5. Approve the request as platform admin. Confirm the Owner receives an approval notification and the activated branch/staff quantities appear in **Successfully activated add-ons** and usage limits.
6. Repeat with a rejected request and confirm the rejection notification and status are visible.
