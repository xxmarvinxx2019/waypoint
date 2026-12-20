-- Workspace-scoped private Realtime notifications.
-- Run after 20261219_waypoint_operational_notifications.sql and the platform-admin
-- notification migration. Existing notification rows remain the durable source of truth.
begin;

-- Each authenticated user may subscribe only to their own private notification topic.
drop policy if exists workspace_notifications_realtime_receive on realtime.messages;
create policy workspace_notifications_realtime_receive
  on realtime.messages
  for select to authenticated
  using (
    realtime.topic() like 'workspace-notifications:%:' || auth.uid()::text
    and exists (
      select 1
      from public.business_memberships bm
      where bm.user_id = auth.uid()
        and bm.status = 'active'
        and bm.business_id::text = split_part(realtime.topic(), ':', 2)
    )
  );

create or replace function public.broadcast_workspace_notification()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Broadcast only an opaque row identifier. The browser reloads the row through
  -- the authenticated API/RLS path, which keeps notification content private.
  perform realtime.send(
    jsonb_build_object('notification_id', new.id),
    'notification_created',
    'workspace-notifications:' || new.business_id::text || ':' || new.user_id::text,
    true
  );
  return new;
end;
$$;

revoke all on function public.broadcast_workspace_notification() from public, anon, authenticated;

drop trigger if exists workspace_notification_realtime_broadcast on public.notifications;
create trigger workspace_notification_realtime_broadcast
after insert on public.notifications
for each row
execute function public.broadcast_workspace_notification();

commit;
