-- Faster unread badge queries and cross-tab realtime updates for notification state.
begin;
create index if not exists idx_notifications_unread_badge
  on public.notifications (business_id, user_id)
  where read_at is null and dismissed_at is null;

drop trigger if exists workspace_notification_realtime_broadcast on public.notifications;
create trigger workspace_notification_realtime_broadcast
after insert or update of read_at, dismissed_at, resolved_at on public.notifications
for each row
execute function public.broadcast_workspace_notification();
commit;
