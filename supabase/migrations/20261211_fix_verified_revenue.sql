-- Fix verified revenue to include approved Early Access requests.
-- Early Access customer payments are stored in access_requests, not payment_submissions.
-- Count approved and account_issued requests once, plus approved subscription payment submissions.
begin;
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
      'verified_revenue', (
        coalesce((select sum(amount) from public.payment_submissions where status = 'approved'), 0)
        +
        coalesce((select sum(amount) from public.access_requests where status in ('approved', 'account_issued')), 0)
      )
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
commit;
