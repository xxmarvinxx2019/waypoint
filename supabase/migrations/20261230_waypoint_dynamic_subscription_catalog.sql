-- Dynamic subscription catalog shared by Admin, landing page and checkout.
begin;

alter table public.subscription_plans
  add column if not exists is_published boolean not null default false,
  add column if not exists is_featured boolean not null default false,
  add column if not exists display_order integer not null default 100,
  add column if not exists allow_manual_payment boolean not null default true,
  add column if not exists allow_paddle_payment boolean not null default false,
  add column if not exists paddle_price_id text;

-- Preserve the existing Early Access offer as a published catalog entry.
update public.subscription_plans
set name = case when name = 'Waypoint Early Access – 12 Months' then 'Waypoint Essentials' else name end,
    is_published = true,
    display_order = case when name in ('Waypoint Early Access – 12 Months','Waypoint Essentials') then 1 else display_order end,
    allow_manual_payment = true,
    allow_paddle_payment = coalesce(nullif(paddle_price_id,''),'') <> ''
where name in ('Waypoint Early Access – 12 Months','Waypoint Essentials');

-- Existing active plans remain visible after the catalog becomes the public source of truth.
update public.subscription_plans set is_published=true where is_active=true and is_published=false;

alter table public.access_requests add column if not exists plan_id uuid references public.subscription_plans(id);

-- Dynamic prices are stored from the selected catalog plan, never accepted from browser input.
alter table public.access_requests drop constraint if exists access_requests_amount_check;
alter table public.access_requests drop constraint if exists access_requests_currency_code_check;
alter table public.access_requests add constraint access_requests_currency_code_check check (currency_code in ('PHP','USD'));

create or replace function public.admin_save_plan_v2(
  p_id uuid, p_name text, p_description text, p_price numeric, p_currency text,
  p_period text, p_access_days integer, p_features jsonb, p_limits jsonb,
  p_is_active boolean, p_is_published boolean, p_is_featured boolean,
  p_display_order integer, p_allow_manual boolean, p_allow_paddle boolean,
  p_paddle_price_id text
) returns uuid language plpgsql security definer set search_path=public as $$
declare v_id uuid; v_limits jsonb;
begin
  if not public.is_platform_admin() then raise exception 'Platform administrator access required'; end if;
  if trim(coalesce(p_name,''))='' or p_price < 0 or p_currency not in ('PHP','USD') or p_period not in ('monthly','quarterly','yearly','custom') or p_access_days < 1 then raise exception 'Invalid plan details'; end if;
  if p_allow_paddle and nullif(trim(coalesce(p_paddle_price_id,'')),'') is null then raise exception 'A Paddle Price ID is required when Paddle is enabled for this plan'; end if;
  v_limits := coalesce(p_limits,'{}'::jsonb) || jsonb_build_object('access_days',p_access_days);
  if p_id is null then
    insert into public.subscription_plans(name,description,price,currency_code,billing_period,features,limits,is_active,is_published,is_featured,display_order,allow_manual_payment,allow_paddle_payment,paddle_price_id)
    values(trim(p_name),p_description,p_price,p_currency,p_period,coalesce(p_features,'{}'),v_limits,p_is_active,p_is_published,p_is_featured,p_display_order,p_allow_manual,p_allow_paddle,nullif(trim(coalesce(p_paddle_price_id,'')),'')) returning id into v_id;
  else
    update public.subscription_plans set name=trim(p_name),description=p_description,price=p_price,currency_code=p_currency,billing_period=p_period,features=coalesce(p_features,'{}'),limits=v_limits,is_active=p_is_active,is_published=p_is_published,is_featured=p_is_featured,display_order=p_display_order,allow_manual_payment=p_allow_manual,allow_paddle_payment=p_allow_paddle,paddle_price_id=nullif(trim(coalesce(p_paddle_price_id,'')),'') ,updated_at=now() where id=p_id returning id into v_id;
    if v_id is null then raise exception 'Plan not found'; end if;
  end if;
  insert into public.audit_logs(actor_user_id,action,entity_type,entity_id,metadata)
  values(auth.uid(),'subscription_plan.catalog_saved','subscription_plan',v_id,jsonb_build_object('name',p_name,'price',p_price,'currency',p_currency,'active',p_is_active,'published',p_is_published,'manual',p_allow_manual,'paddle',p_allow_paddle));
  return v_id;
end $$;

grant execute on function public.admin_save_plan_v2(uuid,text,text,numeric,text,text,integer,jsonb,jsonb,boolean,boolean,boolean,integer,boolean,boolean,text) to authenticated;

create or replace function public.public_list_subscription_plans()
returns table(id uuid,name text,description text,price numeric,currency_code text,billing_period text,features jsonb,limits jsonb,is_featured boolean,display_order integer,allow_manual_payment boolean,allow_paddle_payment boolean,paddle_price_id text)
language sql stable security definer set search_path=public as $$
  select p.id,p.name,p.description,p.price,p.currency_code,p.billing_period,p.features,p.limits,p.is_featured,p.display_order,p.allow_manual_payment,
    (p.allow_paddle_payment and p.paddle_price_id is not null and coalesce((select paddle_enabled from public.payment_gateway_settings where id=true),false)) as allow_paddle_payment,
    p.paddle_price_id
  from public.subscription_plans p where p.is_active=true and p.is_published=true
  order by p.display_order,p.created_at;
$$;
revoke all on function public.public_list_subscription_plans() from public;
grant execute on function public.public_list_subscription_plans() to anon,authenticated;

-- New public requests must be created through the server API. Keep historical rows intact.
drop policy if exists access_requests_public_submit on public.access_requests;
revoke insert on public.access_requests from anon, authenticated;


-- Provision against the exact plan captured on the access request. Legacy rows
-- without plan_id continue to use the historical Early Access plan.
create or replace function public.admin_provision_waypoint_access_request(
 p_access_request_id uuid, p_customer_email text
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
 v_admin uuid := auth.uid(); v_request public.access_requests%rowtype; v_user uuid;
 v_business uuid; v_plan uuid; v_owner_role uuid; v_slug text; v_days integer;
begin
 if v_admin is null or not public.is_platform_admin() then raise exception 'Platform administrator access required'; end if;
 select * into v_request from public.access_requests where id=p_access_request_id and status='approved' for update;
 if v_request.id is null then raise exception 'Approved access request not found'; end if;
 select id into v_user from auth.users where lower(email)=lower(trim(p_customer_email)) limit 1;
 if v_user is null then raise exception 'Create or invite this customer in Supabase Authentication first, then retry.'; end if;
 if exists(select 1 from public.business_memberships where user_id=v_user and business_id in (select id from public.businesses where lower(name)=lower(v_request.company_name))) then raise exception 'This customer already has a membership for a business with this name.'; end if;
 v_slug := left(regexp_replace(lower(v_request.company_name), '[^a-z0-9]+', '-', 'g'), 35) || '-' || substr(replace(gen_random_uuid()::text,'-',''),1,8);
 insert into public.businesses(name,slug,industry,country_code,currency_code,timezone,created_by) values(v_request.company_name,v_slug,nullif(v_request.business_type,''),'PH','PHP','Asia/Manila',v_admin) returning id into v_business;
 insert into public.roles(business_id,role_key,name,is_system) values (v_business,'owner','Owner',true),(v_business,'administrator','Administrator',true),(v_business,'manager','Manager',true),(v_business,'staff','Staff',true);
 select id into v_owner_role from public.roles where business_id=v_business and role_key='owner';
 insert into public.business_memberships(business_id,user_id,role_id,status,joined_at) values(v_business,v_user,v_owner_role,'active',now());
 insert into public.role_permissions(role_id,permission_id) select v_owner_role,id from public.permissions on conflict do nothing;
 v_plan := v_request.plan_id;
 if v_plan is null then select id into v_plan from public.subscription_plans where name in ('Waypoint Early Access – 12 Months','Waypoint Essentials') order by created_at limit 1; end if;
 if v_plan is null then raise exception 'The purchased subscription plan could not be located.'; end if;
 select greatest(1,coalesce((limits->>'access_days')::integer,365)) into v_days from public.subscription_plans where id=v_plan;
 insert into public.subscriptions(business_id,plan_id,status,start_date,end_date,activated_at) values(v_business,v_plan,'active',now(),now()+make_interval(days=>v_days),now());
 update public.access_requests set status='account_issued',reviewed_by=v_admin,reviewed_at=now(),admin_notes=coalesce(admin_notes,'') || E'\nAccount provisioned for ' || lower(trim(p_customer_email)) where id=p_access_request_id;
 insert into public.audit_logs(business_id,actor_user_id,action,entity_type,entity_id,metadata) values(v_business,v_admin,'access_request.provisioned','access_request',p_access_request_id,jsonb_build_object('customer_user_id',v_user,'customer_email',lower(trim(p_customer_email)),'subscription_days',v_days,'plan_id',v_plan));
 return v_business;
end; $$;
revoke all on function public.admin_provision_waypoint_access_request(uuid,text) from public;
grant execute on function public.admin_provision_waypoint_access_request(uuid,text) to authenticated;

commit;
