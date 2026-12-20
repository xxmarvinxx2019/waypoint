-- Public paid-access requests. Customers do not create accounts themselves.
begin;

create table if not exists public.access_requests (
 id uuid primary key default gen_random_uuid(),
 full_name text not null check(length(trim(full_name)) between 2 and 120),
 email text not null check(length(trim(email)) between 5 and 254),
 phone text,
 company_name text not null check(length(trim(company_name)) between 2 and 160),
 business_type text,
 payment_method_id uuid not null references public.payment_methods(id),
 amount numeric(12,2) not null default 990 check(amount=990),
 currency_code text not null default 'PHP' check(currency_code='PHP'),
 transaction_reference text not null check(length(trim(transaction_reference)) >= 4),
 payment_date date not null check(payment_date <= current_date),
 receipt_storage_path text not null,
 customer_notes text,
 status text not null default 'pending' check(status in ('pending','approved','rejected','account_issued')),
 admin_notes text,
 reviewed_by uuid references auth.users(id),
 reviewed_at timestamptz,
 created_at timestamptz not null default now()
);
create index if not exists access_requests_review_queue on public.access_requests(status,created_at);
alter table public.access_requests enable row level security;
grant insert on public.access_requests to anon, authenticated;
grant select,update on public.access_requests to authenticated;
drop policy if exists access_requests_public_submit on public.access_requests;
create policy access_requests_public_submit on public.access_requests for insert to anon,authenticated with check (status='pending' and amount=990 and currency_code='PHP' and length(trim(full_name)) between 2 and 120 and length(trim(email)) between 5 and 254 and length(trim(company_name)) between 2 and 160 and length(trim(transaction_reference)) >= 4);
drop policy if exists access_requests_admin_read on public.access_requests;
create policy access_requests_admin_read on public.access_requests for select to authenticated using(public.is_platform_admin());
drop policy if exists access_requests_admin_update on public.access_requests;
create policy access_requests_admin_update on public.access_requests for update to authenticated using(public.is_platform_admin()) with check(public.is_platform_admin());

-- Allow the public application form to display only active payment instructions.
drop policy if exists payment_methods_read_active_public on public.payment_methods;
create policy payment_methods_read_active_public on public.payment_methods for select to anon,authenticated using(is_active=true);
grant select on public.payment_methods to anon;

-- Receipt uploads are private. Public can upload only into a request-scoped folder; only platform admins can read them.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('payment-receipts','payment-receipts',false,5242880,array['image/jpeg','image/png','application/pdf']) on conflict(id) do update set public=false,file_size_limit=5242880,allowed_mime_types=array['image/jpeg','image/png','application/pdf'];
drop policy if exists access_request_receipt_upload on storage.objects;
create policy access_request_receipt_upload on storage.objects for insert to anon,authenticated with check(bucket_id='payment-receipts' and (storage.foldername(name))[1]='public');
drop policy if exists access_request_receipt_admin_read on storage.objects;
create policy access_request_receipt_admin_read on storage.objects for select to authenticated using(bucket_id='payment-receipts' and public.is_platform_admin());

-- After the platform administrator creates/invites the Auth user, this RPC
-- provisions the workspace, owner membership, and 365-day subscription.
create or replace function public.admin_provision_waypoint_access_request(
 p_access_request_id uuid,
 p_customer_email text
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
 v_admin uuid := auth.uid();
 v_request public.access_requests%rowtype;
 v_user uuid;
 v_business uuid;
 v_plan uuid;
 v_owner_role uuid;
 v_slug text;
begin
 if v_admin is null or not public.is_platform_admin() then raise exception 'Platform administrator access required'; end if;
 select * into v_request from public.access_requests where id=p_access_request_id and status='approved' for update;
 if v_request.id is null then raise exception 'Approved access request not found'; end if;
 select id into v_user from auth.users where lower(email)=lower(trim(p_customer_email)) limit 1;
 if v_user is null then raise exception 'Create or invite this customer in Supabase Authentication first, then retry.'; end if;
 if exists(select 1 from public.business_memberships where user_id=v_user and business_id in (select id from public.businesses where lower(name)=lower(v_request.company_name))) then
   raise exception 'This customer already has a membership for a business with this name.';
 end if;
 v_slug := left(regexp_replace(lower(v_request.company_name), '[^a-z0-9]+', '-', 'g'), 35) || '-' || substr(replace(gen_random_uuid()::text,'-',''),1,8);
 insert into public.businesses(name,slug,industry,country_code,currency_code,timezone,created_by)
 values(v_request.company_name,v_slug,nullif(v_request.business_type,''),'PH','PHP','Asia/Manila',v_admin)
 returning id into v_business;
 insert into public.roles(business_id,role_key,name,is_system) values
  (v_business,'owner','Owner',true),(v_business,'administrator','Administrator',true),
  (v_business,'manager','Manager',true),(v_business,'staff','Staff',true);
 select id into v_owner_role from public.roles where business_id=v_business and role_key='owner';
 insert into public.business_memberships(business_id,user_id,role_id,status,joined_at)
 values(v_business,v_user,v_owner_role,'active',now());
 insert into public.role_permissions(role_id,permission_id)
 select v_owner_role,id from public.permissions on conflict do nothing;
 select id into v_plan from public.subscription_plans where name='Waypoint Early Access – 12 Months' and is_active=true limit 1;
 if v_plan is null then raise exception 'Waypoint Early Access plan is missing. Run the launch pricing migration first.'; end if;
 insert into public.subscriptions(business_id,plan_id,status,start_date,end_date,activated_at)
 values(v_business,v_plan,'active',now(),now()+interval '365 days',now());
 update public.access_requests set status='account_issued',reviewed_by=v_admin,reviewed_at=now(),admin_notes=coalesce(admin_notes,'') || E'\nAccount provisioned for ' || lower(trim(p_customer_email)) where id=p_access_request_id;
 insert into public.audit_logs(business_id,actor_user_id,action,entity_type,entity_id,metadata)
 values(v_business,v_admin,'access_request.provisioned','access_request',p_access_request_id,jsonb_build_object('customer_user_id',v_user,'customer_email',lower(trim(p_customer_email)),'subscription_days',365));
 return v_business;
end;
$$;
revoke all on function public.admin_provision_waypoint_access_request(uuid,text) from public;
grant execute on function public.admin_provision_waypoint_access_request(uuid,text) to authenticated;

commit;
