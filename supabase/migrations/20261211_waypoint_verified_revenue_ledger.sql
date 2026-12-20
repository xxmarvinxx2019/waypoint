-- Waypoint verified revenue ledger
-- A single append-only source of truth for cash payments that have been verified.
-- Run once in Supabase SQL Editor after the existing Waypoint migrations.

begin;

create table if not exists public.verified_revenue_ledger (
  id uuid primary key default gen_random_uuid(),
  source_type text not null check (source_type in ('access_request','payment_submission','refund_adjustment')),
  source_id uuid not null,
  entry_type text not null default 'payment' check (entry_type in ('payment','refund')),
  customer_name text,
  customer_email text,
  business_name text,
  amount numeric(18,2) not null,
  currency_code char(3) not null default 'PHP',
  payment_reference text,
  payment_date date,
  verified_at timestamptz not null default now(),
  verified_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  constraint verified_revenue_ledger_source_unique unique(source_type, source_id, entry_type),
  constraint verified_revenue_ledger_nonzero_amount check (amount <> 0)
);

create index if not exists verified_revenue_ledger_verified_at_idx
  on public.verified_revenue_ledger(verified_at desc);
create index if not exists verified_revenue_ledger_customer_idx
  on public.verified_revenue_ledger(lower(customer_email));

alter table public.verified_revenue_ledger enable row level security;
revoke all on public.verified_revenue_ledger from anon, authenticated;
grant select on public.verified_revenue_ledger to authenticated;

drop policy if exists verified_revenue_ledger_admin_read on public.verified_revenue_ledger;
create policy verified_revenue_ledger_admin_read
  on public.verified_revenue_ledger
  for select to authenticated
  using (public.is_platform_admin());

-- Trigger handler for Early Access request approvals.
create or replace function public.record_access_request_revenue()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status in ('approved','account_issued')
     and (tg_op = 'INSERT' or old.status not in ('approved','account_issued')) then
    insert into public.verified_revenue_ledger (
      source_type, source_id, entry_type, customer_name, customer_email,
      business_name, amount, currency_code, payment_reference, payment_date,
      verified_at, verified_by
    ) values (
      'access_request', new.id, 'payment', new.full_name, lower(trim(new.email)),
      new.company_name, new.amount, new.currency_code, new.transaction_reference,
      new.payment_date, coalesce(new.reviewed_at, now()), new.reviewed_by
    )
    on conflict (source_type, source_id, entry_type) do nothing;
  end if;
  return new;
end;
$$;

drop trigger if exists access_request_revenue_ledger_trigger on public.access_requests;
create trigger access_request_revenue_ledger_trigger
after insert or update of status on public.access_requests
for each row execute function public.record_access_request_revenue();

-- Trigger handler for ordinary subscription payment approvals.
create or replace function public.record_payment_submission_revenue()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_business_name text;
  v_customer_email text;
begin
  if new.status = 'approved' and (tg_op = 'INSERT' or old.status <> 'approved') then
    select b.name into v_business_name
    from public.businesses b where b.id = new.business_id;

    select lower(u.email) into v_customer_email
    from auth.users u where u.id = new.submitted_by;

    insert into public.verified_revenue_ledger (
      source_type, source_id, entry_type, customer_name, customer_email,
      business_name, amount, currency_code, payment_reference, payment_date,
      verified_at, verified_by
    ) values (
      'payment_submission', new.id, 'payment', null, v_customer_email,
      v_business_name, new.amount, new.currency_code, new.transaction_reference,
      new.payment_date, now(), auth.uid()
    )
    on conflict (source_type, source_id, entry_type) do nothing;
  end if;
  return new;
end;
$$;

drop trigger if exists payment_submission_revenue_ledger_trigger on public.payment_submissions;
create trigger payment_submission_revenue_ledger_trigger
after insert or update of status on public.payment_submissions
for each row execute function public.record_payment_submission_revenue();

-- Backfill all historical verified Early Access payments. The unique key makes this safe to rerun.
insert into public.verified_revenue_ledger (
  source_type, source_id, entry_type, customer_name, customer_email,
  business_name, amount, currency_code, payment_reference, payment_date,
  verified_at, verified_by
)
select
  'access_request', ar.id, 'payment', ar.full_name, lower(trim(ar.email)),
  ar.company_name, ar.amount, ar.currency_code, ar.transaction_reference,
  ar.payment_date, coalesce(ar.reviewed_at, ar.created_at), ar.reviewed_by
from public.access_requests ar
where ar.status in ('approved','account_issued')
on conflict (source_type, source_id, entry_type) do nothing;

-- Backfill approved payments from existing subscriptions.
insert into public.verified_revenue_ledger (
  source_type, source_id, entry_type, customer_name, customer_email,
  business_name, amount, currency_code, payment_reference, payment_date,
  verified_at, verified_by
)
select
  'payment_submission', ps.id, 'payment', null, lower(u.email),
  b.name, ps.amount, ps.currency_code, ps.transaction_reference,
  ps.payment_date, coalesce(pv.verified_at, ps.submitted_at), pv.verified_by
from public.payment_submissions ps
left join public.businesses b on b.id = ps.business_id
left join auth.users u on u.id = ps.submitted_by
left join lateral (
  select verified_at, verified_by
  from public.payment_verifications
  where payment_submission_id = ps.id and decision = 'approved'
  order by verified_at desc limit 1
) pv on true
where ps.status = 'approved'
on conflict (source_type, source_id, entry_type) do nothing;

-- Rebuild the existing overview RPC with the same response contract, but read revenue
-- from the ledger instead of guessing across workflow tables.
create or replace function public.admin_get_platform_overview()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_result jsonb;
begin
  if auth.uid() is null or not public.is_platform_admin() then
    raise exception 'Platform administrator access required';
  end if;

  select jsonb_build_object(
    'metrics', jsonb_build_object(
      'businesses', (select count(*) from public.businesses),
      'active_businesses', (select count(*) from public.businesses where status = 'active'),
      'users', (select count(*) from public.profiles),
      'active_subscriptions', (select count(*) from public.subscriptions where status = 'active' and (end_date is null or end_date >= now())),
      'pending_access_requests', (select count(*) from public.access_requests where status = 'pending'),
      'pending_payments', (select count(*) from public.payment_submissions where status = 'pending'),
      'demo_requests', (select count(*) from public.demo_requests where status in ('new','contacted')),
      'verified_revenue', coalesce((select sum(amount) from public.verified_revenue_ledger), 0)
    ),
    'recent_businesses', coalesce((
      select jsonb_agg(row_data order by created_at desc)
      from (
        select jsonb_build_object(
          'id', b.id,
          'name', b.name,
          'industry', b.industry,
          'status', b.status,
          'created_at', b.created_at,
          'subscription_status', s.status,
          'subscription_end_date', s.end_date
        ) as row_data, b.created_at
        from public.businesses b
        left join lateral (
          select status, end_date from public.subscriptions
          where business_id = b.id order by created_at desc limit 1
        ) s on true
        order by b.created_at desc limit 8
      ) recent
    ), '[]'::jsonb),
    'recent_access_requests', coalesce((
      select jsonb_agg(row_data order by created_at desc)
      from (
        select jsonb_build_object(
          'id', id, 'full_name', full_name, 'email', email,
          'company_name', company_name, 'amount', amount,
          'status', status, 'created_at', created_at
        ) as row_data, created_at
        from public.access_requests
        order by created_at desc limit 6
      ) recent
    ), '[]'::jsonb),
    'recent_demo_requests', coalesce((
      select jsonb_agg(row_data order by created_at desc)
      from (
        select jsonb_build_object(
          'id', id, 'full_name', full_name, 'work_email', work_email,
          'company_name', company_name, 'status', status, 'created_at', created_at
        ) as row_data, created_at
        from public.demo_requests
        order by created_at desc limit 5
      ) recent
    ), '[]'::jsonb)
  ) into v_result;

  return v_result;
end;
$$;

revoke all on function public.admin_get_platform_overview() from public;
grant execute on function public.admin_get_platform_overview() to authenticated;

create or replace function public.admin_get_verified_revenue_total()
returns numeric
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not public.is_platform_admin() then
    raise exception 'Platform administrator access required';
  end if;
  return coalesce((select sum(amount) from public.verified_revenue_ledger), 0);
end;
$$;

revoke all on function public.admin_get_verified_revenue_total() from public;
grant execute on function public.admin_get_verified_revenue_total() to authenticated;

revoke all on function public.record_access_request_revenue() from public;
revoke all on function public.record_payment_submission_revenue() from public;

commit;
