-- Waypoint demo workspaces: isolated, non-revenue, time-limited access.
begin;

alter table public.businesses
  add column if not exists is_demo boolean not null default false,
  add column if not exists demo_expires_at timestamptz;

create table if not exists public.demo_accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  business_id uuid not null references public.businesses(id) on delete cascade,
  demo_request_id uuid references public.demo_requests(id) on delete set null,
  contact_name text not null,
  contact_email text not null,
  company_name text not null,
  status text not null default 'active' check (status in ('active','expired','revoked','converted')),
  starts_at timestamptz not null default now(),
  expires_at timestamptz not null,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(user_id, business_id)
);
create index if not exists demo_accounts_status_expiry_idx on public.demo_accounts(status, expires_at desc);
create index if not exists demo_accounts_email_idx on public.demo_accounts(lower(contact_email));

alter table public.demo_accounts enable row level security;
revoke all on public.demo_accounts from anon, public;
grant select on public.demo_accounts to authenticated;
drop policy if exists demo_accounts_admin_read on public.demo_accounts;
create policy demo_accounts_admin_read on public.demo_accounts for select to authenticated using (public.is_platform_admin());

create or replace function public.admin_create_demo_workspace(
  p_user_id uuid,
  p_contact_name text,
  p_contact_email text,
  p_company_name text,
  p_expires_at timestamptz,
  p_demo_request_id uuid default null
) returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  v_admin uuid := auth.uid();
  v_business uuid;
  v_owner_role uuid;
  v_slug text;
begin
  if v_admin is null or not public.is_platform_admin() then raise exception 'Platform administrator access required'; end if;
  if p_user_id is null or not exists(select 1 from auth.users where id=p_user_id and lower(email)=lower(trim(p_contact_email))) then raise exception 'The demo Auth account does not exist or its email does not match'; end if;
  if p_expires_at <= now() or p_expires_at > now() + interval '31 days' then raise exception 'Demo expiry must be within the next 31 days'; end if;
  if exists(select 1 from public.demo_accounts where user_id=p_user_id and status='active' and expires_at>now()) then raise exception 'This user already has an active demo account'; end if;

  v_slug := left(regexp_replace(lower(trim(p_company_name)), '[^a-z0-9]+', '-', 'g'), 35) || '-demo-' || substr(replace(gen_random_uuid()::text,'-',''),1,8);
  insert into public.businesses(name,slug,industry,country_code,currency_code,timezone,created_by,is_demo,demo_expires_at)
  values(trim(p_company_name) || ' (Demo)',v_slug,null,'PH','PHP','Asia/Manila',v_admin,true,p_expires_at)
  returning id into v_business;

  insert into public.roles(business_id,role_key,name,is_system)
  values(v_business,'owner','Owner',true),(v_business,'administrator','Administrator',true),(v_business,'manager','Manager',true),(v_business,'staff','Staff',true);
  select id into v_owner_role from public.roles where business_id=v_business and role_key='owner' limit 1;
  insert into public.business_memberships(business_id,user_id,role_id,status,joined_at)
  values(v_business,p_user_id,v_owner_role,'active',now());
  insert into public.role_permissions(role_id,permission_id)
  select v_owner_role,id from public.permissions on conflict do nothing;

  insert into public.demo_accounts(user_id,business_id,demo_request_id,contact_name,contact_email,company_name,expires_at,created_by)
  values(p_user_id,v_business,p_demo_request_id,trim(p_contact_name),lower(trim(p_contact_email)),trim(p_company_name),p_expires_at,v_admin);

  if p_demo_request_id is not null then
    update public.demo_requests set status='completed' where id=p_demo_request_id;
  end if;
  insert into public.audit_logs(business_id,actor_user_id,action,entity_type,entity_id,metadata)
  values(v_business,v_admin,'demo_account.created','demo_account',v_business,jsonb_build_object('user_id',p_user_id,'email',lower(trim(p_contact_email)),'expires_at',p_expires_at));
  return v_business;
end;
$$;

create or replace function public.admin_list_demo_accounts(p_search text default '', p_status text default 'all', p_page integer default 1, p_page_size integer default 15)
returns jsonb language plpgsql security definer set search_path=public
as $$
declare v_result jsonb;
begin
 if not public.is_platform_admin() then raise exception 'Platform administrator access required'; end if;
 update public.demo_accounts set status='expired',updated_at=now() where status='active' and expires_at<=now();
 with filtered as (
  select d.id,d.user_id,d.business_id,d.contact_name,d.contact_email,d.company_name,d.status,d.starts_at,d.expires_at,d.created_at,b.name as business_label
  from public.demo_accounts d join public.businesses b on b.id=d.business_id
  where (coalesce(p_search,'')='' or d.contact_name ilike '%'||p_search||'%' or d.contact_email ilike '%'||p_search||'%' or d.company_name ilike '%'||p_search||'%')
    and (p_status='all' or d.status=p_status)
 ), page_rows as (select * from filtered order by created_at desc limit greatest(1,least(p_page_size,100)) offset (greatest(1,p_page)-1)*greatest(1,least(p_page_size,100)))
 select jsonb_build_object('items',coalesce((select jsonb_agg(to_jsonb(x)) from page_rows x),'[]'::jsonb),'total',(select count(*) from filtered),'page',greatest(1,p_page),'page_size',greatest(1,least(p_page_size,100))) into v_result;
 return v_result;
end;
$$;

create or replace function public.admin_update_demo_account(p_demo_account_id uuid,p_action text,p_new_expiry timestamptz default null)
returns void language plpgsql security definer set search_path=public
as $$
declare v_row public.demo_accounts%rowtype;
begin
 if not public.is_platform_admin() then raise exception 'Platform administrator access required'; end if;
 select * into v_row from public.demo_accounts where id=p_demo_account_id for update;
 if v_row.id is null then raise exception 'Demo account not found'; end if;
 if p_action='revoke' then
   update public.demo_accounts set status='revoked',updated_at=now() where id=p_demo_account_id;
   update public.businesses set status='suspended' where id=v_row.business_id;
 elsif p_action='extend' then
   if p_new_expiry is null or p_new_expiry<=now() or p_new_expiry>now()+interval '31 days' then raise exception 'Choose a valid expiry within the next 31 days'; end if;
   update public.demo_accounts set status='active',expires_at=p_new_expiry,updated_at=now() where id=p_demo_account_id;
   update public.businesses set status='active',demo_expires_at=p_new_expiry where id=v_row.business_id;
 else raise exception 'Unsupported demo account action'; end if;
 insert into public.audit_logs(business_id,actor_user_id,action,entity_type,entity_id,metadata)
 values(v_row.business_id,auth.uid(),'demo_account.'||p_action,'demo_account',p_demo_account_id,jsonb_build_object('expires_at',p_new_expiry));
end;
$$;

revoke all on function public.admin_create_demo_workspace(uuid,text,text,text,timestamptz,uuid) from public;
revoke all on function public.admin_list_demo_accounts(text,text,integer,integer) from public;
revoke all on function public.admin_update_demo_account(uuid,text,timestamptz) from public;
grant execute on function public.admin_create_demo_workspace(uuid,text,text,text,timestamptz,uuid) to authenticated;
grant execute on function public.admin_list_demo_accounts(text,text,integer,integer) to authenticated;
grant execute on function public.admin_update_demo_account(uuid,text,timestamptz) to authenticated;


-- Keep demo identities and workspaces out of paid-customer administration metrics.
alter table public.profiles add column if not exists account_type text not null default 'customer';

create or replace function public.admin_list_users(p_search text default '',p_status text default 'all',p_page integer default 1,p_page_size integer default 20)
returns jsonb language plpgsql security definer set search_path=public as $$
declare r jsonb;
begin
 if not public.is_platform_admin() then raise exception 'Platform administrator access required'; end if;
 with base as (
  select p.id,p.full_name,p.email,p.phone,p.created_at,
   coalesce((select string_agg(b.name,', ' order by b.name) from public.business_memberships bm join public.businesses b on b.id=bm.business_id where bm.user_id=p.id and bm.status='active' and coalesce(b.is_demo,false)=false),'') businesses,
   coalesce((select string_agg(distinct x.role_key,', ') from public.platform_user_roles x where x.user_id=p.id),'') platform_roles,
   coalesce((select bool_or(bm.status='active' and coalesce(b.is_demo,false)=false) from public.business_memberships bm join public.businesses b on b.id=bm.business_id where bm.user_id=p.id),false) has_active_membership
  from public.profiles p where coalesce(p.account_type,'customer')<>'demo'
   and (coalesce(p_search,'')='' or p.full_name ilike '%'||p_search||'%' or coalesce(p.email,'') ilike '%'||p_search||'%')
 ), f as (select * from base where p_status='all' or (p_status='active' and has_active_membership) or (p_status='no_business' and not has_active_membership) or (p_status='platform_admin' and platform_roles like '%platform_admin%'))
 select jsonb_build_object('items',coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at desc) from (select * from f order by created_at desc limit greatest(1,least(p_page_size,100)) offset (greatest(1,p_page)-1)*greatest(1,least(p_page_size,100))) x),'[]'::jsonb),'total',(select count(*) from f),'page',greatest(1,p_page),'page_size',greatest(1,least(p_page_size,100))) into r;
 return r;
end $$;

create or replace function public.admin_list_businesses(p_search text default '',p_status text default 'all',p_page integer default 1,p_page_size integer default 20)
returns jsonb language plpgsql security definer set search_path=public as $$
declare r jsonb;
begin
 if not public.is_platform_admin() then raise exception 'Platform administrator access required'; end if;
 with f as (select b.id,b.name,b.slug,b.industry,b.status,b.currency_code,b.country_code,b.created_at,
  (select count(*) from public.business_memberships bm where bm.business_id=b.id and bm.status='active') members,
  (select s.status from public.subscriptions s where s.business_id=b.id order by s.created_at desc limit 1) subscription_status
  from public.businesses b where coalesce(b.is_demo,false)=false and (coalesce(p_search,'')='' or b.name ilike '%'||p_search||'%' or b.slug ilike '%'||p_search||'%') and (p_status='all' or b.status=p_status))
 select jsonb_build_object('items',coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at desc) from (select * from f order by created_at desc limit greatest(1,least(p_page_size,100)) offset (greatest(1,p_page)-1)*greatest(1,least(p_page_size,100))) x),'[]'::jsonb),'total',(select count(*) from f),'page',greatest(1,p_page),'page_size',greatest(1,least(p_page_size,100))) into r;
 return r;
end $$;

create or replace function public.admin_get_platform_overview()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_result jsonb;
begin
 if auth.uid() is null or not public.is_platform_admin() then raise exception 'Platform administrator access required'; end if;
 select jsonb_build_object('metrics',jsonb_build_object(
  'businesses',(select count(*) from public.businesses where coalesce(is_demo,false)=false),
  'active_businesses',(select count(*) from public.businesses where status='active' and coalesce(is_demo,false)=false),
  'users',(select count(*) from public.profiles where coalesce(account_type,'customer')<>'demo'),
  'active_subscriptions',(select count(*) from public.subscriptions s join public.businesses b on b.id=s.business_id where s.status='active' and (s.end_date is null or s.end_date>=now()) and coalesce(b.is_demo,false)=false),
  'pending_access_requests',(select count(*) from public.access_requests where status='pending'),
  'pending_payments',(select count(*) from public.payment_submissions where status='pending'),
  'demo_requests',(select count(*) from public.demo_requests where status in ('new','contacted')),
  'verified_revenue',(coalesce((select sum(ps.amount) from public.payment_submissions ps join public.businesses b on b.id=ps.business_id where ps.status='approved' and coalesce(b.is_demo,false)=false),0)+coalesce((select sum(ar.amount) from public.access_requests ar where ar.status in ('approved','account_issued')),0))
 ),'recent_businesses',coalesce((select jsonb_agg(row_data order by created_at desc) from (select jsonb_build_object('id',b.id,'name',b.name,'industry',b.industry,'status',b.status,'created_at',b.created_at,'subscription_status',s.status,'subscription_end_date',s.end_date) row_data,b.created_at from public.businesses b left join lateral(select status,end_date from public.subscriptions where business_id=b.id order by created_at desc limit 1)s on true where coalesce(b.is_demo,false)=false order by b.created_at desc limit 8) recent),'[]'::jsonb),
 'recent_access_requests',coalesce((select jsonb_agg(row_data order by created_at desc) from (select jsonb_build_object('id',id,'full_name',full_name,'email',email,'company_name',company_name,'amount',amount,'status',status,'created_at',created_at) row_data,created_at from public.access_requests order by created_at desc limit 6) recent),'[]'::jsonb),
 'recent_demo_requests',coalesce((select jsonb_agg(row_data order by created_at desc) from (select jsonb_build_object('id',id,'full_name',full_name,'work_email',work_email,'company_name',company_name,'status',status,'created_at',created_at) row_data,created_at from public.demo_requests order by created_at desc limit 5) recent),'[]'::jsonb)) into v_result;
 return v_result;
end $$;
revoke all on function public.admin_list_users(text,text,integer,integer),public.admin_list_businesses(text,text,integer,integer),public.admin_get_platform_overview() from public;
grant execute on function public.admin_list_users(text,text,integer,integer),public.admin_list_businesses(text,text,integer,integer),public.admin_get_platform_overview() to authenticated;

commit;
