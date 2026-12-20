-- Waypoint: automatically provision a default branch for every business.
-- Apply after the existing Waypoint schema and daily-operations migrations.
-- This migration is additive and safe to run more than once.

-- Existing workspaces: create a default active branch where none exists.
insert into public.branches (business_id, name, code, status)
select b.id, 'Main Branch', 'MAIN', 'active'
from public.businesses b
where not exists (
  select 1 from public.branches br
  where br.business_id = b.id and br.status = 'active'
)
on conflict do nothing;

-- Future workspaces: the trigger runs inside the business-creation transaction,
-- so onboarding cannot finish with a workspace that has no active default branch.
create or replace function public.provision_default_branch_for_business()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (
    select 1 from public.branches br
    where br.business_id = new.id and br.status = 'active'
  ) then
    insert into public.branches (business_id, name, code, status)
    values (new.id, 'Main Branch', 'MAIN', 'active')
    on conflict do nothing;
  end if;
  return new;
end;
$$;

revoke all on function public.provision_default_branch_for_business() from public;

drop trigger if exists businesses_provision_default_branch on public.businesses;
create trigger businesses_provision_default_branch
after insert on public.businesses
for each row execute function public.provision_default_branch_for_business();

-- Repair workspaces that may have been created while the trigger was absent.
insert into public.branches (business_id, name, code, status)
select b.id, 'Main Branch', 'MAIN', 'active'
from public.businesses b
where not exists (
  select 1 from public.branches br
  where br.business_id = b.id and br.status = 'active'
)
on conflict do nothing;
