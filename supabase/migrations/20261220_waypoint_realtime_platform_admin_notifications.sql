-- Persistent platform-admin notifications with private Supabase Realtime Broadcast.
-- Run after the existing Waypoint platform-admin and access-request migrations.
begin;

create table if not exists public.platform_admin_notifications (
  id uuid primary key default gen_random_uuid(),
  notification_type text not null,
  title text not null,
  message text not null,
  related_access_request_id uuid references public.access_requests(id) on delete set null,
  dedupe_key text not null unique,
  created_at timestamptz not null default now(),
  read_at timestamptz,
  dismissed_at timestamptz
);

create index if not exists platform_admin_notifications_created_idx
  on public.platform_admin_notifications (created_at desc);
create index if not exists platform_admin_notifications_unread_idx
  on public.platform_admin_notifications (created_at desc)
  where read_at is null and dismissed_at is null;

-- Backfill notifications for payment requests that were already pending
-- before this migration is installed.
insert into public.platform_admin_notifications (
  notification_type, title, message, related_access_request_id, dedupe_key, created_at
)
select
  'payment_submitted',
  'New payment submitted',
  format('%s submitted payment proof for %s.', ar.full_name, ar.company_name),
  ar.id,
  'access-request-payment:' || ar.id::text,
  ar.created_at
from public.access_requests ar
where ar.status = 'pending'
on conflict (dedupe_key) do nothing;

alter table public.platform_admin_notifications enable row level security;
revoke all on public.platform_admin_notifications from anon, public;
grant select on public.platform_admin_notifications to authenticated;
grant update (read_at, dismissed_at) on public.platform_admin_notifications to authenticated;

drop policy if exists platform_admin_notifications_admin_read on public.platform_admin_notifications;
create policy platform_admin_notifications_admin_read
  on public.platform_admin_notifications
  for select to authenticated
  using (public.is_platform_admin());

drop policy if exists platform_admin_notifications_admin_update on public.platform_admin_notifications;
create policy platform_admin_notifications_admin_update
  on public.platform_admin_notifications
  for update to authenticated
  using (public.is_platform_admin())
  with check (public.is_platform_admin());

-- A new pending access request creates one durable notification. The unique
-- dedupe key prevents duplicate notifications if the trigger is retried.
create or replace function public.create_platform_admin_payment_notification()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status <> 'pending' then
    return new;
  end if;

  insert into public.platform_admin_notifications (
    notification_type,
    title,
    message,
    related_access_request_id,
    dedupe_key
  ) values (
    'payment_submitted',
    'New payment submitted',
    format('%s submitted payment proof for %s.', new.full_name, new.company_name),
    new.id,
    'access-request-payment:' || new.id::text
  )
  on conflict (dedupe_key) do nothing;

  return new;
end;
$$;

revoke all on function public.create_platform_admin_payment_notification() from public, anon, authenticated;

drop trigger if exists access_request_admin_payment_notification on public.access_requests;
create trigger access_request_admin_payment_notification
after insert on public.access_requests
for each row
execute function public.create_platform_admin_payment_notification();

-- Broadcast only the notification identifier; admins fetch the protected row
-- through RLS rather than receiving payment/customer details over the socket.
create or replace function public.broadcast_platform_admin_notification()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform realtime.send(
    jsonb_build_object('notification_id', new.id),
    'admin_notification_created',
    'platform-admin-notifications',
    true
  );
  return new;
end;
$$;

revoke all on function public.broadcast_platform_admin_notification() from public, anon, authenticated;

drop trigger if exists platform_admin_notification_realtime_broadcast on public.platform_admin_notifications;
create trigger platform_admin_notification_realtime_broadcast
after insert on public.platform_admin_notifications
for each row
execute function public.broadcast_platform_admin_notification();

-- Private Broadcast channel authorization: only platform admins may subscribe.
drop policy if exists platform_admin_notifications_realtime_receive on realtime.messages;
create policy platform_admin_notifications_realtime_receive
  on realtime.messages
  for select to authenticated
  using (
    realtime.topic() = 'platform-admin-notifications'
    and public.is_platform_admin()
  );

commit;
