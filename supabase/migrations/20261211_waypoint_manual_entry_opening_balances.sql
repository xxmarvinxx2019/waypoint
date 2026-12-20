-- Waypoint manual entry: opening balance register
-- Safe to run after the original Waypoint schema and workspace dashboard migrations.
begin;
create table if not exists public.business_opening_balances (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  balance_type text not null check (balance_type in ('cash_on_hand','accounts_receivable','accounts_payable','other_asset','other_liability')),
  amount numeric(18,4) not null check (amount >= 0),
  as_of_date date not null,
  notes text,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);
create index if not exists business_opening_balances_business_date_idx
  on public.business_opening_balances (business_id, as_of_date desc);
alter table public.business_opening_balances enable row level security;
drop policy if exists business_opening_balances_read on public.business_opening_balances;
create policy business_opening_balances_read on public.business_opening_balances
  for select to authenticated
  using (public.is_platform_admin() or public.is_business_member(business_id));
drop policy if exists business_opening_balances_insert on public.business_opening_balances;
create policy business_opening_balances_insert on public.business_opening_balances
  for insert to authenticated
  with check (public.has_business_permission(business_id,'finance.manage') or public.is_platform_admin());
drop policy if exists business_opening_balances_update on public.business_opening_balances;
create policy business_opening_balances_update on public.business_opening_balances
  for update to authenticated
  using (public.has_business_permission(business_id,'finance.manage') or public.is_platform_admin())
  with check (public.has_business_permission(business_id,'finance.manage') or public.is_platform_admin());
commit;
