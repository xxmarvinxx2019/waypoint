-- Allow authorized business members to register CSV data sources.
-- Import row writes remain protected by the existing integrations.manage permission policies.
begin;
drop policy if exists data_sources_manage on public.data_sources;
create policy data_sources_manage on public.data_sources
for all to authenticated
using (public.has_business_permission(business_id,'integrations.manage') or public.is_platform_admin())
with check (public.has_business_permission(business_id,'integrations.manage') or public.is_platform_admin());
commit;
