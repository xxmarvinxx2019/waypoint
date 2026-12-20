-- Waypoint launch access, demo requests and private payment receipts.
-- Run this migration AFTER the original Waypoint starter schema.
begin;

insert into public.subscription_plans(name, description, price, currency_code, billing_period, features, limits, is_active)
values (
  'Waypoint Early Access – 12 Months',
  'Introductory one-time payment for twelve months of Waypoint access. Manual renewal; no automatic recurring charge.',
  990.00, 'PHP', 'custom',
  '{"dashboard":true,"sales_analytics":true,"inventory_intelligence":true,"financial_analytics":true,"data_imports":true,"reports_exports":true,"ai_insights":true,"available_automations":true}'::jsonb,
  '{"access_days":365,"ai_usage":"fair_use","automation_usage":"fair_use","sync":"supported_connectors_and_limits_apply"}'::jsonb,
  true
)
on conflict (name) do update set description=excluded.description, price=excluded.price, features=excluded.features, limits=excluded.limits, is_active=true;

create table if not exists public.demo_requests (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  work_email text not null,
  company_name text not null,
  business_type text,
  preferred_date date,
  preferred_time text,
  notes text,
  status text not null default 'new' check(status in ('new','contacted','scheduled','completed','cancelled')),
  created_at timestamptz not null default now()
);
alter table public.demo_requests enable row level security;
grant insert on public.demo_requests to anon, authenticated;
grant select,update on public.demo_requests to authenticated;
drop policy if exists "demo_requests_public_submit" on public.demo_requests;
create policy "demo_requests_public_submit" on public.demo_requests for insert to anon, authenticated
with check (length(trim(full_name)) between 2 and 120 and length(trim(work_email)) between 5 and 254 and length(trim(company_name)) between 2 and 160);
drop policy if exists "demo_requests_admin_read" on public.demo_requests;
create policy "demo_requests_admin_read" on public.demo_requests for select to authenticated using(public.is_platform_admin());
drop policy if exists "demo_requests_admin_update" on public.demo_requests;
create policy "demo_requests_admin_update" on public.demo_requests for update to authenticated using(public.is_platform_admin()) with check(public.is_platform_admin());

create or replace function public.submit_waypoint_early_access_payment(
  p_business_id uuid,
  p_payment_method_id uuid,
  p_transaction_reference text,
  p_payment_date date,
  p_receipt_storage_path text,
  p_customer_notes text default null
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_plan uuid;
  v_subscription uuid;
  v_submission uuid;
begin
  if v_user is null then raise exception 'Authentication required'; end if;
  if not public.has_business_permission(p_business_id, 'subscription.manage') then raise exception 'You do not have permission to manage this business subscription'; end if;
  if length(trim(coalesce(p_transaction_reference,''))) < 4 then raise exception 'Enter a valid transaction reference'; end if;
  if p_payment_date is null or p_payment_date > current_date then raise exception 'Enter a valid payment date'; end if;
  if p_receipt_storage_path is null or p_receipt_storage_path not like v_user::text || '/%' then raise exception 'A valid payment receipt is required'; end if;
  if not exists(select 1 from public.payment_methods where id=p_payment_method_id and is_active=true) then raise exception 'Selected payment method is unavailable'; end if;
  select id into v_plan from public.subscription_plans where name='Waypoint Early Access – 12 Months' and is_active=true limit 1;
  if v_plan is null then raise exception 'Early Access plan is not configured'; end if;
  insert into public.subscriptions(business_id,plan_id,status) values(p_business_id,v_plan,'pending') returning id into v_subscription;
  insert into public.payment_submissions(business_id,subscription_id,payment_method_id,amount,currency_code,transaction_reference,payment_date,receipt_storage_path,customer_notes,status,submitted_by)
  values(p_business_id,v_subscription,p_payment_method_id,990.00,'PHP',trim(p_transaction_reference),p_payment_date,p_receipt_storage_path,nullif(trim(coalesce(p_customer_notes,'')),''),'pending',v_user)
  returning id into v_submission;
  return v_submission;
end;
$$;
revoke all on function public.submit_waypoint_early_access_payment(uuid,uuid,text,date,text,text) from public;
grant execute on function public.submit_waypoint_early_access_payment(uuid,uuid,text,date,text,text) to authenticated;

-- Public QR images contain payment instructions only; private receipts remain in payment-receipts.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('payment-qr','payment-qr',true,5242880,array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public=true,file_size_limit=5242880,allowed_mime_types=array['image/jpeg','image/png','image/webp'];
drop policy if exists "payment_qr_public_read" on storage.objects;
create policy "payment_qr_public_read" on storage.objects for select to anon, authenticated using(bucket_id='payment-qr');
drop policy if exists "payment_qr_admin_upload" on storage.objects;
create policy "payment_qr_admin_upload" on storage.objects for insert to authenticated with check(bucket_id='payment-qr' and public.is_platform_admin());
drop policy if exists "payment_qr_admin_update" on storage.objects;
create policy "payment_qr_admin_update" on storage.objects for update to authenticated using(bucket_id='payment-qr' and public.is_platform_admin()) with check(bucket_id='payment-qr' and public.is_platform_admin());
drop policy if exists "payment_qr_admin_delete" on storage.objects;
create policy "payment_qr_admin_delete" on storage.objects for delete to authenticated using(bucket_id='payment-qr' and public.is_platform_admin());

-- Private bucket. Receipt objects are scoped to the submitting user's folder.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('payment-receipts','payment-receipts',false,5242880,array['image/jpeg','image/png','application/pdf'])
on conflict (id) do update set public=false,file_size_limit=5242880,allowed_mime_types=array['image/jpeg','image/png','application/pdf'];
drop policy if exists "payment_receipts_user_upload" on storage.objects;
create policy "payment_receipts_user_upload" on storage.objects for insert to authenticated
with check(bucket_id='payment-receipts' and (storage.foldername(name))[1]=auth.uid()::text);
drop policy if exists "payment_receipts_owner_read" on storage.objects;
create policy "payment_receipts_owner_read" on storage.objects for select to authenticated
using(bucket_id='payment-receipts' and ((storage.foldername(name))[1]=auth.uid()::text or public.is_platform_admin()));


create or replace function public.verify_waypoint_early_access_payment(
  p_payment_submission_id uuid,
  p_decision text,
  p_verification_notes text default null
) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_subscription uuid;
  v_business uuid;
begin
  if v_user is null or not public.is_platform_admin() then raise exception 'Platform administrator access required'; end if;
  if p_decision not in ('approved','rejected') then raise exception 'Invalid verification decision'; end if;
  select subscription_id,business_id into v_subscription,v_business from public.payment_submissions where id=p_payment_submission_id and status='pending' for update;
  if v_subscription is null then raise exception 'Pending payment submission not found'; end if;
  update public.payment_submissions set status=p_decision where id=p_payment_submission_id;
  insert into public.payment_verifications(payment_submission_id,verified_by,decision,verification_notes)
  values(p_payment_submission_id,v_user,p_decision,nullif(trim(coalesce(p_verification_notes,'')),''));
  if p_decision='approved' then
    update public.subscriptions set status='active',start_date=now(),end_date=now()+interval '365 days',activated_at=now(),updated_at=now() where id=v_subscription;
  else
    update public.subscriptions set status='cancelled',updated_at=now() where id=v_subscription;
  end if;
  insert into public.audit_logs(business_id,actor_user_id,action,entity_type,entity_id,metadata)
  values(v_business,v_user,'payment.'||p_decision,'payment_submission',p_payment_submission_id,jsonb_build_object('subscription_id',v_subscription,'notes',p_verification_notes));
end;
$$;
revoke all on function public.verify_waypoint_early_access_payment(uuid,text,text) from public;
grant execute on function public.verify_waypoint_early_access_payment(uuid,text,text) to authenticated;

commit;
