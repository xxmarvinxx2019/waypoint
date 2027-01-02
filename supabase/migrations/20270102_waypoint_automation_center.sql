-- Waypoint Automation Center: event-driven low-stock and expense threshold alerts.
-- Apply after the core Waypoint schema. Rules are business-scoped and only owners/managers
-- with automations.manage can create or change them.
begin;

create table if not exists public.automation_rules (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  created_by uuid not null references auth.users(id),
  name text not null check (length(trim(name)) between 2 and 120),
  rule_type text not null check (rule_type in ('low_stock','expense_threshold')),
  config jsonb not null default '{}'::jsonb,
  status text not null default 'active' check (status in ('active','paused')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists automation_rules_business_status_idx
  on public.automation_rules(business_id,status,created_at desc);

create table if not exists public.automation_runs (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  rule_id uuid references public.automation_rules(id) on delete set null,
  rule_name text not null,
  event_type text not null,
  status text not null default 'success' check (status in ('success','skipped','failed')),
  message text not null,
  dedupe_key text not null,
  created_at timestamptz not null default now(),
  unique (business_id,dedupe_key)
);
create index if not exists automation_runs_business_created_idx
  on public.automation_runs(business_id,created_at desc);

alter table public.automation_rules enable row level security;
alter table public.automation_runs enable row level security;
revoke all on public.automation_rules, public.automation_runs from anon;
grant select,insert,update,delete on public.automation_rules to authenticated;
grant select on public.automation_runs to authenticated;

drop policy if exists automation_rules_read on public.automation_rules;
create policy automation_rules_read on public.automation_rules for select to authenticated
using (public.has_business_permission(business_id,'automations.view') or public.has_business_permission(business_id,'automations.manage'));
drop policy if exists automation_rules_insert on public.automation_rules;
create policy automation_rules_insert on public.automation_rules for insert to authenticated
with check (public.has_business_permission(business_id,'automations.manage') and created_by=auth.uid());
drop policy if exists automation_rules_update on public.automation_rules;
create policy automation_rules_update on public.automation_rules for update to authenticated
using (public.has_business_permission(business_id,'automations.manage'))
with check (public.has_business_permission(business_id,'automations.manage'));
drop policy if exists automation_rules_delete on public.automation_rules;
create policy automation_rules_delete on public.automation_rules for delete to authenticated
using (public.has_business_permission(business_id,'automations.manage'));

drop policy if exists automation_runs_read on public.automation_runs;
create policy automation_runs_read on public.automation_runs for select to authenticated
using (public.has_business_permission(business_id,'automations.view') or public.has_business_permission(business_id,'automations.manage'));

create or replace function public.execute_waypoint_inventory_automations()
returns trigger language plpgsql security definer set search_path=''
as $$
declare r record; v_product text; v_branch text; v_qty numeric; v_level numeric; v_key text;
begin
  v_qty := coalesce(new.quantity_on_hand,0);
  v_level := coalesce(new.reorder_level,0);
  if v_qty > v_level then return new; end if;
  select p.name into v_product from public.products p where p.id=new.product_id;
  select b.name into v_branch from public.branches b where b.id=new.branch_id;
  for r in select * from public.automation_rules
    where business_id=new.business_id and status='active' and rule_type='low_stock'
      and (coalesce(config->>'branch_id','all')='all' or config->>'branch_id'=new.branch_id::text)
  loop
    v_key := 'low-stock:'||r.id::text||':'||new.id::text||':'||coalesce(new.updated_at::text,now()::text)||':'||v_qty::text;
    if exists(select 1 from public.automation_runs where business_id=new.business_id and dedupe_key=v_key) then continue; end if;
    insert into public.automation_runs(business_id,rule_id,rule_name,event_type,status,message,dedupe_key)
      values(new.business_id,r.id,r.name,'low_stock','success',
        coalesce(v_product,'A product')||' in '||coalesce(v_branch,'a branch')||' has '||v_qty::text||
        ' in stock (reorder level: '||v_level::text||').',v_key)
      on conflict (business_id,dedupe_key) do nothing;
    insert into public.notifications(business_id,user_id,title,message,notification_type,severity,source_key,href)
      values(new.business_id,r.created_by,
        case when v_qty<=0 then 'Product out of stock' else 'Low stock alert' end,
        coalesce(v_product,'A product')||' in '||coalesce(v_branch,'a branch')||' has '||v_qty::text||
        ' remaining (reorder level: '||v_level::text||').',
        'automation',case when v_qty<=0 then 'critical' else 'warning' end,
        'automation:'||r.id::text||':'||new.id::text||':'||md5(v_key),'/dashboard/inventory')
      on conflict do nothing;
  end loop;
  return new;
end; $$;

drop trigger if exists waypoint_inventory_automation_trigger on public.inventory_records;
create trigger waypoint_inventory_automation_trigger
after insert or update of quantity_on_hand,reorder_level,branch_id on public.inventory_records
for each row execute function public.execute_waypoint_inventory_automations();

create or replace function public.execute_waypoint_expense_automations()
returns trigger language plpgsql security definer set search_path=''
as $$
declare r record; v_branch text; v_threshold numeric; v_key text;
begin
  if tg_op='UPDATE' and new.amount=old.amount then return new; end if;
  select b.name into v_branch from public.branches b where b.id=new.branch_id;
  for r in select * from public.automation_rules
    where business_id=new.business_id and status='active' and rule_type='expense_threshold'
      and (coalesce(config->>'branch_id','all')='all' or config->>'branch_id'=coalesce(new.branch_id::text,''))
  loop
    v_threshold := coalesce((r.config->>'amount')::numeric,0);
    if coalesce(new.amount,0) < v_threshold then continue; end if;
    v_key := 'expense-threshold:'||r.id::text||':'||new.id::text||':'||new.id::text||':'||coalesce(new.expense_date::text,now()::text)||':'||new.amount::text;
    insert into public.automation_runs(business_id,rule_id,rule_name,event_type,status,message,dedupe_key)
      values(new.business_id,r.id,r.name,'expense_threshold','success',
        'Expense of '||new.amount::text||' for '||coalesce(new.category,'Uncategorized')||
        ' in '||coalesce(v_branch,'business-wide')||' reached the configured threshold.',v_key)
      on conflict (business_id,dedupe_key) do nothing;
    insert into public.notifications(business_id,user_id,title,message,notification_type,severity,source_key,href)
      values(new.business_id,r.created_by,'Expense threshold reached',
        'An expense of '||new.amount::text||' for '||coalesce(new.category,'Uncategorized')||
        ' in '||coalesce(v_branch,'business-wide')||' reached your configured threshold.',
        'automation','warning','automation:'||r.id::text||':'||new.id::text||':'||md5(v_key),'/dashboard/finance')
      on conflict do nothing;
  end loop;
  return new;
end; $$;

drop trigger if exists waypoint_expense_automation_trigger on public.expenses;
create trigger waypoint_expense_automation_trigger
after insert or update of amount,branch_id on public.expenses
for each row execute function public.execute_waypoint_expense_automations();

commit;
