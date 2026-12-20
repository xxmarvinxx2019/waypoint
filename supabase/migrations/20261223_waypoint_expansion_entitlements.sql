-- Waypoint annual branch and staffing entitlements.
-- Base allowance: 3 active branches and 3 active workspace memberships (including Owner).
-- Add-on purchases are requested by the workspace Owner and activated only after payment verification.

create table if not exists public.business_expansion_addons (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  bundle_code text not null check (bundle_code in ('branch_only','staff_only','branch_starter','branch_growth','branch_plus')),
  branch_quantity integer not null default 0 check (branch_quantity >= 0),
  staff_quantity integer not null default 0 check (staff_quantity >= 0),
  amount_php numeric(12,2) not null check (amount_php >= 0),
  status text not null default 'pending' check (status in ('pending','active','rejected','expired')),
  payment_method text,
  payment_reference text,
  notes text,
  starts_at timestamptz,
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists business_expansion_addons_active_idx on public.business_expansion_addons(business_id,status,expires_at);
create index if not exists business_expansion_addons_pending_idx on public.business_expansion_addons(status,created_at desc);
alter table public.business_expansion_addons enable row level security;
drop policy if exists "Workspace members can read expansion purchases" on public.business_expansion_addons;
create policy "Workspace members can read expansion purchases" on public.business_expansion_addons for select to authenticated
using (exists(select 1 from public.business_memberships bm join public.roles r on r.id=bm.role_id where bm.business_id=business_expansion_addons.business_id and bm.user_id=auth.uid() and bm.status='active' and r.role_key='owner'));
grant select on public.business_expansion_addons to authenticated;

create or replace function public.waypoint_expansion_entitlements(p_business_id uuid)
returns jsonb language plpgsql security definer set search_path=public as $$
declare v_subscription public.subscriptions%rowtype; v_branches integer; v_staff integer; v_add_branches integer:=0; v_add_staff integer:=0; v_pending integer:=0;
begin
 if auth.uid() is not null and not exists(select 1 from public.business_memberships bm where bm.business_id=p_business_id and bm.user_id=auth.uid() and bm.status='active') then raise exception 'Workspace access required'; end if;
 select * into v_subscription from public.subscriptions where business_id=p_business_id order by created_at desc limit 1;
 select count(*) into v_branches from public.branches where business_id=p_business_id and status='active';
 select count(*) into v_staff from public.business_memberships where business_id=p_business_id and status='active';
 select coalesce(sum(branch_quantity),0),coalesce(sum(staff_quantity),0) into v_add_branches,v_add_staff from public.business_expansion_addons where business_id=p_business_id and status='active' and (expires_at is null or expires_at>=now());
 select count(*) into v_pending from public.business_expansion_addons where business_id=p_business_id and status='pending';
 return jsonb_build_object('included_branches',3,'included_users',3,'additional_branches',v_add_branches,'additional_users',v_add_staff,'branch_limit',3+v_add_branches,'user_limit',3+v_add_staff,'active_branches',v_branches,'active_users',v_staff,'pending_requests',v_pending,'subscription_status',v_subscription.status,'subscription_end_date',v_subscription.end_date);
end $$;
revoke all on function public.waypoint_expansion_entitlements(uuid) from public;
grant execute on function public.waypoint_expansion_entitlements(uuid) to authenticated;

create or replace function public.enforce_waypoint_branch_entitlement()
returns trigger language plpgsql security definer set search_path=public as $$
declare v_business uuid; v_status text; v_limit integer; v_count integer;
begin
 v_business:=coalesce(new.business_id,old.business_id); v_status:=coalesce(new.status,old.status);
 if tg_op='DELETE' then return old; end if;
 if v_status='active' then
   perform pg_advisory_xact_lock(hashtextextended(v_business::text,0));
   select 3+coalesce(sum(branch_quantity),0)::integer into v_limit from public.business_expansion_addons where business_id=v_business and status='active' and (expires_at is null or expires_at>=now());
   select count(*) into v_count from public.branches where business_id=v_business and status='active' and (tg_op<>'UPDATE' or id<>new.id);
   if v_count>=v_limit then raise exception 'BRANCH_ENTITLEMENT_LIMIT: Your plan includes % active branches. Purchase an expansion bundle to activate another branch.',v_limit; end if;
 end if;
 return new;
end $$;
drop trigger if exists waypoint_branch_entitlement_guard on public.branches;
create trigger waypoint_branch_entitlement_guard before insert or update of status on public.branches for each row execute function public.enforce_waypoint_branch_entitlement();

create or replace function public.enforce_waypoint_user_entitlement()
returns trigger language plpgsql security definer set search_path=public as $$
declare v_business uuid; v_status text; v_limit integer; v_count integer;
begin
 v_business:=coalesce(new.business_id,old.business_id); v_status:=coalesce(new.status,old.status);
 if tg_op='DELETE' then return old; end if;
 if v_status='active' then
   perform pg_advisory_xact_lock(hashtextextended(v_business::text,1));
   select 3+coalesce(sum(staff_quantity),0)::integer into v_limit from public.business_expansion_addons where business_id=v_business and status='active' and (expires_at is null or expires_at>=now());
   select count(*) into v_count from public.business_memberships where business_id=v_business and status='active' and (tg_op<>'UPDATE' or id<>new.id);
   if v_count>=v_limit then raise exception 'USER_ENTITLEMENT_LIMIT: Your plan includes % active user accounts. Purchase a staffing or branch bundle to add another team member.',v_limit; end if;
 end if;
 return new;
end $$;
drop trigger if exists waypoint_membership_entitlement_guard on public.business_memberships;
create trigger waypoint_membership_entitlement_guard before insert or update of status on public.business_memberships for each row execute function public.enforce_waypoint_user_entitlement();

comment on table public.business_expansion_addons is 'Owner-requested branch and staffing add-ons; pending purchases do not grant entitlements. Admin activates only after payment verification.';
