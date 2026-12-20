-- Waypoint workspace RBAC baseline
-- Owner is the only unrestricted role. Administrator is powerful but cannot transfer ownership
-- or manage billing. Manager and Staff receive least-privilege operational permissions.
begin;

-- Preserve the existing permission catalogue; this migration only changes role assignments.
do $$
declare
  r record;
  p record;
begin
  for r in
    select id, business_id, role_key
    from public.roles
    where role_key in ('owner','administrator','manager','staff')
  loop
    -- Rebuild the role's grants deterministically so old broad defaults do not survive.
    delete from public.role_permissions where role_id = r.id;

    for p in
      select id, permission_key
      from public.permissions
    loop
      if r.role_key = 'owner' then
        insert into public.role_permissions(role_id, permission_id)
        values (r.id, p.id)
        on conflict do nothing;

      elsif r.role_key = 'administrator' then
        -- Administrators can manage the workspace except ownership and subscription/billing.
        if p.permission_key not in (
          'subscription.manage','billing.manage','workspace.transfer_ownership',
          'ownership.manage','platform.admin'
        ) then
          insert into public.role_permissions(role_id, permission_id)
          values (r.id, p.id)
          on conflict do nothing;
        end if;

      elsif r.role_key = 'manager' then
        -- Managers run operations, but cannot manage users, roles, branches, billing or integrations.
        if p.permission_key in (
          'sales.manage','inventory.manage','finance.manage','customers.manage',
          'suppliers.manage','purchasing.manage','reports.view','dashboard.view',
          'sales.view','inventory.view','finance.view','customers.view',
          'suppliers.view','purchasing.view','notifications.view'
        ) then
          insert into public.role_permissions(role_id, permission_id)
          values (r.id, p.id)
          on conflict do nothing;
        end if;

      elsif r.role_key = 'staff' then
        -- Staff can record sales and view the operational information needed at point of sale.
        if p.permission_key in (
          'sales.manage','sales.create','sales.view','customers.view',
          'products.view','inventory.view','dashboard.view'
        ) then
          insert into public.role_permissions(role_id, permission_id)
          values (r.id, p.id)
          on conflict do nothing;
        end if;
      end if;
    end loop;
  end loop;
end $$;

-- Do not allow a workspace administrator to promote anyone to Owner via role assignment.
create or replace function public.workspace_can_manage_role(p_business_id uuid, p_target_role_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select
    exists (
      select 1
      from public.business_memberships bm
      join public.roles actor_role on actor_role.id = bm.role_id
      where bm.business_id = p_business_id
        and bm.user_id = auth.uid()
        and bm.status = 'active'
        and actor_role.role_key = 'owner'
    )
    or (
      exists (
        select 1
        from public.business_memberships bm
        join public.roles actor_role on actor_role.id = bm.role_id
        where bm.business_id = p_business_id
          and bm.user_id = auth.uid()
          and bm.status = 'active'
          and actor_role.role_key = 'administrator'
      )
      and exists (
        select 1 from public.roles target_role
        where target_role.id = p_target_role_id
          and target_role.business_id = p_business_id
          and target_role.role_key <> 'owner'
      )
    );
$$;

revoke all on function public.workspace_can_manage_role(uuid,uuid) from public;
grant execute on function public.workspace_can_manage_role(uuid,uuid) to authenticated;

commit;
