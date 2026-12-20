-- Durable notifications for workspace expansion purchases.
-- Reuses the existing platform_admin_notifications and notifications systems.
begin;

alter table public.platform_admin_notifications
  add column if not exists related_expansion_addon_id uuid
  references public.business_expansion_addons(id) on delete cascade;

create index if not exists platform_admin_notifications_expansion_idx
  on public.platform_admin_notifications(related_expansion_addon_id)
  where related_expansion_addon_id is not null;

-- Backfill requests that were already waiting for review before this migration.
insert into public.platform_admin_notifications (
  notification_type, title, message, related_expansion_addon_id, dedupe_key, created_at
)
select
  'expansion_addon_submitted',
  'New workspace add-on payment',
  format('%s submitted a ₱%s add-on payment for %s branch(es) and %s staff seat(s).',
    coalesce(b.name, 'A workspace'), to_char(a.amount_php, 'FM999,999,990.00'), a.branch_quantity, a.staff_quantity),
  a.id,
  'expansion-addon-payment:' || a.id::text,
  a.created_at
from public.business_expansion_addons a
left join public.businesses b on b.id = a.business_id
where a.status = 'pending'
on conflict (dedupe_key) do nothing;

create or replace function public.notify_admin_expansion_addon_submitted()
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
    related_expansion_addon_id,
    dedupe_key
  ) values (
    'expansion_addon_submitted',
    'New workspace add-on payment',
    format('A workspace submitted a ₱%s add-on payment for %s branch(es) and %s staff seat(s).',
      to_char(new.amount_php, 'FM999,999,990.00'), new.branch_quantity, new.staff_quantity),
    new.id,
    'expansion-addon-payment:' || new.id::text
  )
  on conflict (dedupe_key) do nothing;

  return new;
end;
$$;

revoke all on function public.notify_admin_expansion_addon_submitted() from public, anon, authenticated;

drop trigger if exists business_expansion_addon_admin_notification on public.business_expansion_addons;
create trigger business_expansion_addon_admin_notification
after insert on public.business_expansion_addons
for each row execute function public.notify_admin_expansion_addon_submitted();

commit;
