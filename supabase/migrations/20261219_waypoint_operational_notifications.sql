-- Operational notification metadata and idempotency for Waypoint.
alter table public.notifications add column if not exists severity text not null default 'info';
alter table public.notifications add column if not exists source_key text;
alter table public.notifications add column if not exists href text;
alter table public.notifications add column if not exists dismissed_at timestamptz;
alter table public.notifications add column if not exists resolved_at timestamptz;

create unique index if not exists uq_notifications_user_source
  on public.notifications (business_id, user_id, source_key)
  where source_key is not null;
create index if not exists idx_notifications_user_unread
  on public.notifications (business_id, user_id, created_at desc)
  where read_at is null and dismissed_at is null;

-- Keep notification rows private to their owning workspace user.
alter table public.notifications enable row level security;
drop policy if exists "Users can read own workspace notifications" on public.notifications;
create policy "Users can read own workspace notifications"
  on public.notifications for select to authenticated
  using (user_id = auth.uid());
drop policy if exists "Users can update own workspace notifications" on public.notifications;
create policy "Users can update own workspace notifications"
  on public.notifications for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "Users can insert own workspace notifications" on public.notifications;
create policy "Users can insert own workspace notifications"
  on public.notifications for insert to authenticated
  with check (user_id = auth.uid());
