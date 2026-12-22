-- Notify platform administrators when a Paddle access request is verified.
-- Also backfill verified Paddle requests that predate this migration.
begin;

-- Keep the existing private broadcast trigger. It will broadcast every inserted
-- notification created below, and the admin client will fetch the protected row.

insert into public.platform_admin_notifications (
  notification_type,
  title,
  message,
  related_access_request_id,
  dedupe_key,
  created_at
)
select
  'payment_verified',
  'Paddle payment verified',
  format('Paddle verified the $%s payment for %s (%s). The access request is ready for account provisioning.',
    to_char(ar.amount, 'FM999,999,990.00'), ar.company_name, ar.email),
  ar.id,
  'paddle-payment-verified:' || ar.id::text,
  coalesce(ar.reviewed_at, ar.created_at)
from public.access_requests ar
where ar.payment_provider = 'paddle'
  and ar.paddle_transaction_id is not null
  and ar.status in ('approved', 'account_issued')
on conflict (dedupe_key) do nothing;

create or replace function public.notify_admin_paddle_payment_verified()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.status is distinct from new.status
     and old.status = 'awaiting_payment'
     and new.status = 'approved'
     and new.payment_provider = 'paddle'
     and new.paddle_transaction_id is not null then
    insert into public.platform_admin_notifications (
      notification_type,
      title,
      message,
      related_access_request_id,
      dedupe_key
    ) values (
      'payment_verified',
      'Paddle payment verified',
      format('Paddle verified the $%s payment for %s (%s). The access request is ready for account provisioning.',
        to_char(new.amount, 'FM999,999,990.00'), new.company_name, new.email),
      new.id,
      'paddle-payment-verified:' || new.id::text
    )
    on conflict (dedupe_key) do nothing;
  end if;

  return new;
end;
$$;

revoke all on function public.notify_admin_paddle_payment_verified()
  from public, anon, authenticated;

drop trigger if exists access_request_paddle_payment_verified_notification
  on public.access_requests;
create trigger access_request_paddle_payment_verified_notification
after update of status on public.access_requests
for each row
execute function public.notify_admin_paddle_payment_verified();

-- Supabase Postgres Changes requires the table to be in the Realtime publication.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1
       from pg_publication_tables
       where pubname = 'supabase_realtime'
         and schemaname = 'public'
         and tablename = 'access_requests'
     ) then
    alter publication supabase_realtime add table public.access_requests;
  end if;
end;
$$;

commit;
