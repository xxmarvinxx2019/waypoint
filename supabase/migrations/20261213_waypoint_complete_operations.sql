-- Waypoint complete operations: editable records, purchasing, returns/voids and private receipts.
-- Apply after 20261212_waypoint_daily_operations.sql.

alter table public.sales add column if not exists status text not null default 'completed';
alter table public.sales add column if not exists voided_at timestamptz;
alter table public.sales add column if not exists voided_by uuid references auth.users(id);
alter table public.sales add column if not exists void_reason text;
alter table public.sales add column if not exists refunded_amount numeric(18,4) not null default 0;
alter table public.expenses add column if not exists status text not null default 'active';
alter table public.expenses add column if not exists updated_at timestamptz not null default now();
alter table public.customers add column if not exists status text not null default 'active';
alter table public.suppliers add column if not exists status text not null default 'active';
alter table public.purchase_orders add column if not exists notes text;
alter table public.purchase_orders add column if not exists updated_at timestamptz not null default now();

create table if not exists public.sale_adjustments (
 id uuid primary key default gen_random_uuid(),
 business_id uuid not null references public.businesses(id) on delete cascade,
 sale_id uuid not null,
 adjustment_type text not null check (adjustment_type in ('return','refund','void')),
 status text not null default 'pending' check (status in ('pending','approved','rejected')),
 amount numeric(18,4) not null default 0 check(amount >= 0),
 reason text not null,
 refund_method text,
 notes text,
 requested_by uuid not null references auth.users(id),
 reviewed_by uuid references auth.users(id),
 reviewed_at timestamptz,
 created_at timestamptz not null default now(),
 foreign key(sale_id,business_id) references public.sales(id,business_id) on delete cascade
);
create table if not exists public.sale_adjustment_items (
 id uuid primary key default gen_random_uuid(),
 business_id uuid not null references public.businesses(id) on delete cascade,
 adjustment_id uuid not null references public.sale_adjustments(id) on delete cascade,
 sale_item_id uuid not null references public.sale_items(id),
 product_id uuid,
 quantity numeric(18,4) not null check(quantity > 0),
 amount numeric(18,4) not null default 0 check(amount >= 0)
);
create table if not exists public.purchase_receipts (
 id uuid primary key default gen_random_uuid(),
 business_id uuid not null references public.businesses(id) on delete cascade,
 purchase_order_id uuid not null references public.purchase_orders(id) on delete cascade,
 storage_path text not null,
 file_name text not null,
 content_type text not null,
 file_size bigint not null check(file_size > 0 and file_size <= 10485760),
 uploaded_by uuid not null references auth.users(id),
 created_at timestamptz not null default now()
);
create table if not exists public.expense_receipts (
 id uuid primary key default gen_random_uuid(),
 business_id uuid not null references public.businesses(id) on delete cascade,
 expense_id uuid not null references public.expenses(id) on delete cascade,
 storage_path text not null,
 file_name text not null,
 content_type text not null,
 file_size bigint not null check(file_size > 0 and file_size <= 10485760),
 uploaded_by uuid not null references auth.users(id),
 created_at timestamptz not null default now()
);

create index if not exists sale_adjustments_business_created_idx on public.sale_adjustments(business_id,created_at desc);
create index if not exists purchase_orders_business_date_idx on public.purchase_orders(business_id,order_date desc);
create index if not exists expense_receipts_expense_idx on public.expense_receipts(expense_id);
create index if not exists purchase_receipts_order_idx on public.purchase_receipts(purchase_order_id);

alter table public.sale_adjustments enable row level security;
alter table public.sale_adjustment_items enable row level security;
alter table public.purchase_receipts enable row level security;
alter table public.expense_receipts enable row level security;

drop policy if exists sale_adjustments_member_read on public.sale_adjustments;
create policy sale_adjustments_member_read on public.sale_adjustments for select to authenticated using (public.is_business_member(business_id));
drop policy if exists sale_adjustment_items_member_read on public.sale_adjustment_items;
create policy sale_adjustment_items_member_read on public.sale_adjustment_items for select to authenticated using (public.is_business_member(business_id));
drop policy if exists purchase_receipts_member_read on public.purchase_receipts;
create policy purchase_receipts_member_read on public.purchase_receipts for select to authenticated using (public.is_business_member(business_id));
drop policy if exists expense_receipts_member_read on public.expense_receipts;
create policy expense_receipts_member_read on public.expense_receipts for select to authenticated using (public.is_business_member(business_id));

-- Private bucket: receipt files are never public. Object paths begin with business UUID.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('waypoint-private-receipts','waypoint-private-receipts',false,10485760,array['image/jpeg','image/png','image/webp','application/pdf'])
on conflict(id) do update set public=false,file_size_limit=10485760,allowed_mime_types=array['image/jpeg','image/png','image/webp','application/pdf'];
drop policy if exists waypoint_receipts_member_read on storage.objects;
create policy waypoint_receipts_member_read on storage.objects for select to authenticated using (
 bucket_id='waypoint-private-receipts' and public.is_business_member((storage.foldername(name))[1]::uuid)
);
drop policy if exists waypoint_receipts_member_insert on storage.objects;
create policy waypoint_receipts_member_insert on storage.objects for insert to authenticated with check (
 bucket_id='waypoint-private-receipts' and public.is_business_member((storage.foldername(name))[1]::uuid)
);
drop policy if exists waypoint_receipts_member_delete on storage.objects;
create policy waypoint_receipts_member_delete on storage.objects for delete to authenticated using (
 bucket_id='waypoint-private-receipts' and public.is_business_member((storage.foldername(name))[1]::uuid)
);

create or replace function public.workspace_create_purchase_order(
 p_business_id uuid,p_supplier_id uuid,p_expected_date date,p_notes text,p_items jsonb
) returns uuid language plpgsql security definer set search_path=public as $$
declare v_branch uuid; v_id uuid:=gen_random_uuid(); v_number text; v_item jsonb; v_product public.products%rowtype; v_qty numeric; v_cost numeric; v_total numeric:=0;
begin
 if auth.uid() is null or not public.is_business_member(p_business_id) or not public.has_business_permission(p_business_id,'inventory.manage') then raise exception 'Inventory management permission required'; end if;
 if p_supplier_id is not null and not exists(select 1 from public.suppliers where id=p_supplier_id and business_id=p_business_id and status='active') then raise exception 'Choose an active supplier'; end if;
 select id into v_branch from public.branches where business_id=p_business_id and status='active' order by created_at limit 1;
 if v_branch is null or not public.can_access_branch(p_business_id,v_branch) then raise exception 'No accessible active branch found'; end if;
 if jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items)=0 then raise exception 'Add at least one item'; end if;
 v_number:='PO-'||to_char(now(),'YYMMDD')||'-'||upper(substr(replace(v_id::text,'-',''),1,6));
 insert into public.purchase_orders(id,business_id,branch_id,supplier_id,order_number,order_date,expected_delivery_date,status,notes,created_by)
 values(v_id,p_business_id,v_branch,p_supplier_id,v_number,current_date,p_expected_date,'submitted',nullif(trim(p_notes),''),auth.uid());
 for v_item in select value from jsonb_array_elements(p_items) loop
   v_qty:=nullif(v_item->>'quantity','')::numeric; v_cost:=nullif(v_item->>'unit_cost','')::numeric;
   if v_qty is null or v_qty<=0 or v_cost is null or v_cost<0 then raise exception 'Invalid purchase quantity or cost'; end if;
   select * into v_product from public.products where id=(v_item->>'product_id')::uuid and business_id=p_business_id and status='active';
   if not found then raise exception 'A selected product is unavailable'; end if;
   insert into public.purchase_order_items(business_id,purchase_order_id,product_id,description,quantity_ordered,unit_cost,line_total)
   values(p_business_id,v_id,v_product.id,v_product.name,v_qty,v_cost,v_qty*v_cost);
   v_total:=v_total+v_qty*v_cost;
 end loop;
 update public.purchase_orders set total_amount=v_total where id=v_id;
 insert into public.audit_logs(business_id,actor_user_id,action,entity_type,entity_id,metadata) values(p_business_id,auth.uid(),'purchase_order.created','purchase_order',v_id,jsonb_build_object('order_number',v_number,'total_amount',v_total));
 return v_id;
end $$;
revoke all on function public.workspace_create_purchase_order(uuid,uuid,date,text,jsonb) from public;
grant execute on function public.workspace_create_purchase_order(uuid,uuid,date,text,jsonb) to authenticated;

create or replace function public.workspace_receive_purchase_order(p_business_id uuid,p_order_id uuid,p_items jsonb,p_notes text default null)
returns void language plpgsql security definer set search_path=public as $$
declare v_order public.purchase_orders%rowtype; v_item jsonb; v_line public.purchase_order_items%rowtype; v_qty numeric;
begin
 if auth.uid() is null or not public.is_business_member(p_business_id) or not public.has_business_permission(p_business_id,'inventory.manage') then raise exception 'Inventory management permission required'; end if;
 select * into v_order from public.purchase_orders where id=p_order_id and business_id=p_business_id for update;
 if not found or v_order.status in ('cancelled','received') then raise exception 'Purchase order cannot be received'; end if;
 if not public.can_access_branch(p_business_id,v_order.branch_id) then raise exception 'Branch access required'; end if;
 for v_item in select value from jsonb_array_elements(p_items) loop
  select * into v_line from public.purchase_order_items where id=(v_item->>'item_id')::uuid and purchase_order_id=p_order_id and business_id=p_business_id for update;
  if not found then raise exception 'Purchase order line not found'; end if;
  v_qty:=nullif(v_item->>'quantity','')::numeric;
  if v_qty is null or v_qty<=0 or v_line.quantity_received+v_qty>v_line.quantity_ordered then raise exception 'Received quantity exceeds outstanding quantity for %',v_line.description; end if;
  update public.purchase_order_items set quantity_received=quantity_received+v_qty where id=v_line.id;
  if v_line.product_id is not null then
   update public.inventory_records set quantity_on_hand=quantity_on_hand+v_qty,updated_at=now() where business_id=p_business_id and branch_id=v_order.branch_id and product_id=v_line.product_id;
   if not found then insert into public.inventory_records(business_id,branch_id,product_id,quantity_on_hand,reorder_level) values(p_business_id,v_order.branch_id,v_line.product_id,v_qty,0); end if;
   insert into public.inventory_movements(business_id,branch_id,product_id,movement_type,quantity_delta,reference_type,reference_id,notes,created_by)
   values(p_business_id,v_order.branch_id,v_line.product_id,'purchase',v_qty,'purchase_order',p_order_id,nullif(trim(p_notes),''),auth.uid());
  end if;
 end loop;
 update public.purchase_orders po set status=case when not exists(select 1 from public.purchase_order_items i where i.purchase_order_id=p_order_id and i.quantity_received<i.quantity_ordered) then 'received' else 'partially_received' end,updated_at=now() where po.id=p_order_id;
 insert into public.audit_logs(business_id,actor_user_id,action,entity_type,entity_id,metadata) values(p_business_id,auth.uid(),'purchase_order.received','purchase_order',p_order_id,jsonb_build_object('received_lines',jsonb_array_length(p_items)));
end $$;
revoke all on function public.workspace_receive_purchase_order(uuid,uuid,jsonb,text) from public;
grant execute on function public.workspace_receive_purchase_order(uuid,uuid,jsonb,text) to authenticated;

create or replace function public.workspace_request_sale_adjustment(p_business_id uuid,p_sale_id uuid,p_type text,p_reason text,p_refund_method text,p_items jsonb default '[]'::jsonb)
returns uuid language plpgsql security definer set search_path=public as $$
declare v_sale public.sales%rowtype; v_id uuid:=gen_random_uuid(); v_item jsonb; v_line public.sale_items%rowtype; v_qty numeric; v_amount numeric:=0; v_returned numeric:=0;
begin
 if auth.uid() is null or not public.is_business_member(p_business_id) or not public.has_business_permission(p_business_id,'sales.manage') then raise exception 'Sales management permission required'; end if;
 if p_type not in ('return','refund','void') or length(trim(coalesce(p_reason,'')))<3 then raise exception 'Choose an adjustment type and provide a reason'; end if;
 select * into v_sale from public.sales where id=p_sale_id and business_id=p_business_id for update;
 if not found or v_sale.status<>'completed' then raise exception 'Only completed sales can be adjusted'; end if;
 if p_type='void' and exists(select 1 from public.sale_adjustments where sale_id=p_sale_id and status='approved') then raise exception 'This sale already has an approved adjustment'; end if;
 if p_type in ('return','void') then
  if jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items)=0 then raise exception 'Select at least one sale item'; end if;
  for v_item in select value from jsonb_array_elements(p_items) loop
   select * into v_line from public.sale_items where id=(v_item->>'sale_item_id')::uuid and sale_id=p_sale_id and business_id=p_business_id;
   if not found then raise exception 'A sale item was not found'; end if;
   v_qty:=nullif(v_item->>'quantity','')::numeric;
   if v_qty is null or v_qty<=0 or v_qty>v_line.quantity then raise exception 'Invalid return quantity'; end if;
   select coalesce(sum(ai.quantity),0) into v_returned from public.sale_adjustment_items ai join public.sale_adjustments a on a.id=ai.adjustment_id where ai.sale_item_id=v_line.id and a.status='approved' and a.adjustment_type in ('return','void');
   if v_returned+v_qty>v_line.quantity then raise exception 'Return quantity exceeds the remaining unreturned quantity for %',v_line.product_name_snapshot; end if;
   v_amount:=v_amount+(v_qty*v_line.unit_price);
  end loop;
  if p_type='void' then v_amount:=v_sale.total_amount-v_sale.refunded_amount; end if;
 else v_amount:=v_sale.total_amount-v_sale.refunded_amount; if v_amount<=0 then raise exception 'No refundable balance remains'; end if; end if;
 insert into public.sale_adjustments(id,business_id,sale_id,adjustment_type,amount,reason,refund_method,requested_by,status)
 values(v_id,p_business_id,p_sale_id,p_type,v_amount,trim(p_reason),p_refund_method,auth.uid(),'pending');
 if p_type in ('return','void') then
  for v_item in select value from jsonb_array_elements(p_items) loop
   select * into v_line from public.sale_items where id=(v_item->>'sale_item_id')::uuid and sale_id=p_sale_id;
   v_qty:=nullif(v_item->>'quantity','')::numeric;
   insert into public.sale_adjustment_items(business_id,adjustment_id,sale_item_id,product_id,quantity,amount)
   values(p_business_id,v_id,v_line.id,v_line.product_id,v_qty,v_qty*v_line.unit_price);
  end loop;
 end if;
 insert into public.audit_logs(business_id,actor_user_id,action,entity_type,entity_id,metadata) values(p_business_id,auth.uid(),'sale_adjustment.requested','sale_adjustment',v_id,jsonb_build_object('sale_id',p_sale_id,'type',p_type,'amount',v_amount));
 return v_id;
end $$;
revoke all on function public.workspace_request_sale_adjustment(uuid,uuid,text,text,text,jsonb) from public;
grant execute on function public.workspace_request_sale_adjustment(uuid,uuid,text,text,text,jsonb) to authenticated;

create or replace function public.workspace_review_sale_adjustment(p_business_id uuid,p_adjustment_id uuid,p_approve boolean,p_notes text default null)
returns void language plpgsql security definer set search_path=public as $$
declare v_adj public.sale_adjustments%rowtype; v_sale public.sales%rowtype; v_line public.sale_adjustment_items%rowtype;
begin
 if auth.uid() is null or not public.is_business_member(p_business_id) or not public.has_business_permission(p_business_id,'sales.manage') then raise exception 'Sales management permission required'; end if;
 select * into v_adj from public.sale_adjustments where id=p_adjustment_id and business_id=p_business_id for update;
 if not found or v_adj.status<>'pending' then raise exception 'Adjustment is no longer pending'; end if;
 if not p_approve then update public.sale_adjustments set status='rejected',reviewed_by=auth.uid(),reviewed_at=now(),notes=nullif(trim(p_notes), '') where id=p_adjustment_id; insert into public.audit_logs(business_id,actor_user_id,action,entity_type,entity_id,metadata) values(p_business_id,auth.uid(),'sale_adjustment.reviewed','sale_adjustment',p_adjustment_id,jsonb_build_object('approved',false,'type',v_adj.adjustment_type)); return; end if;
 select * into v_sale from public.sales where id=v_adj.sale_id and business_id=p_business_id for update;
 if v_adj.adjustment_type in ('return','void') then
  for v_line in select * from public.sale_adjustment_items where adjustment_id=p_adjustment_id loop
   if v_line.product_id is not null and v_sale.branch_id is not null then
    update public.inventory_records set quantity_on_hand=quantity_on_hand+v_line.quantity,updated_at=now() where business_id=p_business_id and branch_id=v_sale.branch_id and product_id=v_line.product_id;
    insert into public.inventory_movements(business_id,branch_id,product_id,movement_type,quantity_delta,reference_type,reference_id,notes,created_by)
    values(p_business_id,v_sale.branch_id,v_line.product_id,'return',v_line.quantity,'sale_adjustment',p_adjustment_id,'Approved customer return',auth.uid());
   end if;
  end loop;
 end if;
 if v_adj.adjustment_type='void' then update public.sales set status='voided',voided_at=now(),voided_by=auth.uid(),void_reason=v_adj.reason where id=v_sale.id;
 elsif v_adj.adjustment_type in ('return','refund') then update public.sales set refunded_amount=refunded_amount+v_adj.amount where id=v_sale.id; end if;
 update public.sale_adjustments set status='approved',reviewed_by=auth.uid(),reviewed_at=now(),notes=nullif(trim(p_notes), '') where id=p_adjustment_id;
 insert into public.audit_logs(business_id,actor_user_id,action,entity_type,entity_id,metadata) values(p_business_id,auth.uid(),'sale_adjustment.reviewed','sale_adjustment',p_adjustment_id,jsonb_build_object('approved',true,'type',v_adj.adjustment_type,'amount',v_adj.amount));
end $$;
revoke all on function public.workspace_review_sale_adjustment(uuid,uuid,boolean,text) from public;
grant execute on function public.workspace_review_sale_adjustment(uuid,uuid,boolean,text) to authenticated;

-- Update policies for soft archive/edit actions. Permissions are checked by existing helpers.
drop policy if exists expenses_member_update on public.expenses;
create policy expenses_member_update on public.expenses for update to authenticated using (public.is_business_member(business_id) and public.has_business_permission(business_id,'finance.manage')) with check (public.is_business_member(business_id) and public.has_business_permission(business_id,'finance.manage'));
drop policy if exists customers_member_update on public.customers;
create policy customers_member_update on public.customers for update to authenticated using (public.is_business_member(business_id) and public.has_business_permission(business_id,'sales.manage')) with check (public.is_business_member(business_id) and public.has_business_permission(business_id,'sales.manage'));
drop policy if exists suppliers_member_update on public.suppliers;
create policy suppliers_member_update on public.suppliers for update to authenticated using (public.is_business_member(business_id) and public.has_business_permission(business_id,'inventory.manage')) with check (public.is_business_member(business_id) and public.has_business_permission(business_id,'inventory.manage'));
drop policy if exists purchase_receipts_member_insert on public.purchase_receipts;
create policy purchase_receipts_member_insert on public.purchase_receipts for insert to authenticated with check (public.is_business_member(business_id) and public.has_business_permission(business_id,'inventory.manage'));
drop policy if exists expense_receipts_member_insert on public.expense_receipts;
create policy expense_receipts_member_insert on public.expense_receipts for insert to authenticated with check (public.is_business_member(business_id) and public.has_business_permission(business_id,'finance.manage'));
