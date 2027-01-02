# Notification performance update

- Header bell now calls the lightweight `GET /api/workspace/notifications?summary=1` endpoint. It only performs an indexed unread-count query and does not scan inventory or reconcile operational alerts.
- Full notification reconciliation remains on the notifications page endpoint, rather than every badge refresh.
- Realtime continues to deliver new notifications; the bell refresh fallback is now 60 seconds and runs only while the page is visible.
- Notification list refreshes no longer replace the current list with a loading state.
- Mark read and dismiss actions update the UI optimistically and roll back if the server rejects the update.
- Added Mark all read.
- Added a database index for unread badge counts and realtime broadcasts for read/dismiss/resolve updates.

Apply `supabase/migrations/20270102_waypoint_notification_performance.sql` in Supabase SQL Editor after the existing notification realtime migration. Test in staging before production.
