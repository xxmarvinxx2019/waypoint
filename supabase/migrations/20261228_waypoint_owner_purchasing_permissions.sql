-- Ensure Owner roles can create and receive purchase orders through database RPC checks.
-- The application treats Owners as unrestricted; these grants align the database
-- permission checks with that established Owner behavior.
begin;

insert into public.permissions(permission_key) values
  ('purchasing.view'),
  ('purchasing.manage'),
  ('purchasing.receive'),
  ('suppliers.view'),
  ('suppliers.manage')
on conflict (permission_key) do nothing;

insert into public.role_permissions(role_id, permission_id)
select r.id, permissions.id
from public.roles r
cross join public.permissions
where lower(r.role_key) = 'owner'
  and permissions.permission_key in (
    'purchasing.view',
    'purchasing.manage',
    'purchasing.receive',
    'suppliers.view',
    'suppliers.manage'
  )
on conflict do nothing;

commit;
