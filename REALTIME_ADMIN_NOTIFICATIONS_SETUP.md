# Waypoint — Supabase Realtime Admin Notifications

This update replaces the admin notification component's 30-second polling with private Supabase Realtime Broadcast and persistent notification records.

## What changed

- Adds `public.platform_admin_notifications` for durable admin notification history and read state.
- Creates one notification when a new `access_requests` row is inserted with `status = 'pending'`.
- Backfills notification records for payment requests that were already pending when the migration runs.
- Uses a PostgreSQL trigger to broadcast a small notification event to the private `platform-admin-notifications` channel.
- Restricts notification reads/updates and private channel subscriptions to users for whom `public.is_platform_admin()` returns true.
- Admin browser loads stored notifications on startup and after reconnecting, then listens for new Broadcast events. No 30-second polling timer remains.

## Supabase setup

1. Open the Supabase project used by Waypoint.
2. Go to **SQL Editor** and create a new query.
3. Open and copy the complete contents of:
   `supabase/migrations/20261220_waypoint_realtime_platform_admin_notifications.sql`
4. Paste the SQL into the editor and run it.
5. Confirm the query completes successfully.
6. Keep the existing environment variables unchanged:

   ```env
   NEXT_PUBLIC_SUPABASE_URL=...
   NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=...
   ```

No `anon` key, service-role key, Vercel Cron, Edge Function, or Realtime table-publication toggle is required for this Broadcast implementation. The project must have Supabase Realtime available/enabled (it is normally enabled for Supabase projects).

## Local test

1. Start Waypoint locally and sign in as a platform administrator in one browser session.
2. Open the public access/payment submission flow in a separate browser session or private window.
3. Submit a test payment request with a test receipt and valid form details. Use a test payment method and do not make a real transfer.
4. The admin notification bell should update without refreshing the page. The bell's small status dot is green when the Realtime subscription is connected.
5. Open the notification and confirm it links to `/admin/payments`. Its unread dot/count should clear after opening.
6. Refresh the admin page. The notification should still be present, with its read state preserved.
7. Close the admin browser, submit another test request, then reopen the admin page. The notification should load from the database even though the browser was offline when it was created.

## Security notes

- The Broadcast payload contains only the notification ID. The browser fetches the notification row using the authenticated Supabase session and RLS.
- Only platform administrators can select notification rows, update read/dismissed timestamps, or subscribe to the private topic.
- Notification rows are created by database triggers, not by an unrestricted client insert endpoint.

## Troubleshooting

- If the bell status dot remains amber, check browser console/network errors and confirm the signed-in account passes `select public.is_platform_admin();` in an authenticated SQL context.
- If SQL reports that `public.is_platform_admin()` does not exist, the project's platform-admin migrations/schema have not been applied; do not remove the authorization checks to work around this.
- If the notification record is created but no live event arrives, reload the admin page. The initial database load should still show the saved notification. Then check the Supabase Realtime service and the `platform_admin_notifications_realtime_receive` policy on `realtime.messages`.
- A disconnected browser cannot display a live toast while closed. The notification is persisted and will appear on the next admin visit. Email delivery is a separate future integration (e.g. Resend).

## Workspace user notifications (Realtime)

The workspace notification bell now subscribes to a private Supabase Broadcast channel scoped to the active business and signed-in user. Existing rows in `public.notifications` remain the durable source of truth; Broadcast sends only the notification row ID, and the client reloads the unread count through the authenticated Waypoint API.

After applying the platform-admin notification migration, also run:

`supabase/migrations/20261221_waypoint_workspace_realtime_notifications.sql`

This migration installs an INSERT trigger on `public.notifications` and a private-channel authorization policy. No additional environment variables or keys are required; the app continues to use `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.

The existing 30-second workspace alert reconciliation remains as a fallback because low-stock and overdue/expiry conditions are currently evaluated by the existing notifications API. Realtime delivery itself is event-driven once a notification row is inserted. A future enhancement can move each business-condition generator into database triggers/scheduled processing for end-to-end event detection without periodic reconciliation.
