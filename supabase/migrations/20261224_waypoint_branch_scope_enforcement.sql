-- Waypoint branch context and access enforcement.
-- Apply after 20261222_waypoint_member_branch_assignments.sql and all operations migrations.
-- Restrictive policies AND with existing workspace/role policies to prevent branch data leakage.
begin;

create or replace function public.can_access_branch(p_business_id uuid, p_branch_id uuid)
returns boolean language sql stable security definer set search_path=public as $$
  select exists (
    select 1 from public.business_memberships bm
    join public.roles r on r.id=bm.role_id
    join public.branches b on b.id=p_branch_id and b.business_id=p_business_id
    where bm.business_id=p_business_id and bm.user_id=auth.uid() and bm.status='active'
      and (r.role_key='owner' or exists (
        select 1 from public.business_membership_branches mb
        where mb.business_id=p_business_id and mb.membership_id=bm.id and mb.branch_id=p_branch_id
      ))
  );
$$;
revoke all on function public.can_access_branch(uuid,uuid) from public;
grant execute on function public.can_access_branch(uuid,uuid) to authenticated;

create or replace function public.can_operate_branch(p_business_id uuid, p_branch_id uuid)
returns boolean language sql stable security definer set search_path=public as $$
  select exists (select 1 from public.branches b where b.id=p_branch_id and b.business_id=p_business_id and b.status='active')
    and public.can_access_branch(p_business_id,p_branch_id);
$$;
revoke all on function public.can_operate_branch(uuid,uuid) from public;
grant execute on function public.can_operate_branch(uuid,uuid) to authenticated;

alter table public.sales enable row level security;
alter table public.sale_items enable row level security;
alter table public.inventory_records enable row level security;
alter table public.inventory_movements enable row level security;
alter table public.purchase_orders enable row level security;
alter table public.purchase_order_items enable row level security;
alter table public.sale_adjustments enable row level security;
alter table public.sale_adjustment_items enable row level security;
alter table public.purchase_receipts enable row level security;
alter table public.expenses add column if not exists branch_id uuid references public.branches(id) on delete set null;
alter table public.expenses enable row level security;
alter table public.expense_receipts enable row level security;
create index if not exists expenses_business_branch_date_idx on public.expenses(business_id,branch_id,expense_date desc);

-- Backfill legacy inventory balances and movements to the earliest active branch in their workspace.
update public.inventory_records ir set branch_id=(select b.id from public.branches b where b.business_id=ir.business_id and b.status='active' order by b.created_at asc limit 1)
where ir.branch_id is null and exists(select 1 from public.branches b where b.business_id=ir.business_id and b.status='active');
update public.inventory_movements im set branch_id=(select b.id from public.branches b where b.business_id=im.business_id and b.status='active' order by b.created_at asc limit 1)
where im.branch_id is null and exists(select 1 from public.branches b where b.business_id=im.business_id and b.status='active');

drop policy if exists waypoint_sales_branch_scope on public.sales;
create policy waypoint_sales_branch_scope on public.sales as restrictive for all to authenticated
using (branch_id is null or public.can_access_branch(business_id, branch_id))
with check (branch_id is not null and public.can_operate_branch(business_id, branch_id));

drop policy if exists waypoint_inventory_records_branch_scope on public.inventory_records;
create policy waypoint_inventory_records_branch_scope on public.inventory_records as restrictive for all to authenticated
using (public.can_access_branch(business_id, branch_id)) with check (public.can_operate_branch(business_id, branch_id));

drop policy if exists waypoint_inventory_movements_branch_scope on public.inventory_movements;
create policy waypoint_inventory_movements_branch_scope on public.inventory_movements as restrictive for all to authenticated
using (public.can_access_branch(business_id, branch_id)) with check (public.can_operate_branch(business_id, branch_id));

drop policy if exists waypoint_purchase_orders_branch_scope on public.purchase_orders;
create policy waypoint_purchase_orders_branch_scope on public.purchase_orders as restrictive for all to authenticated
using (public.can_access_branch(business_id, branch_id)) with check (public.can_operate_branch(business_id, branch_id));

drop policy if exists waypoint_sale_items_branch_scope on public.sale_items;
create policy waypoint_sale_items_branch_scope on public.sale_items as restrictive for all to authenticated
using (exists (select 1 from public.sales s where s.id=sale_id and s.business_id=sale_items.business_id and (s.branch_id is null or public.can_access_branch(s.business_id,s.branch_id)))) with check (exists (select 1 from public.sales s where s.id=sale_id and s.business_id=sale_items.business_id and s.branch_id is not null and public.can_operate_branch(s.business_id,s.branch_id)));

drop policy if exists waypoint_purchase_order_items_branch_scope on public.purchase_order_items;
create policy waypoint_purchase_order_items_branch_scope on public.purchase_order_items as restrictive for all to authenticated
using (exists (select 1 from public.purchase_orders po where po.id=purchase_order_id and po.business_id=purchase_order_items.business_id and public.can_access_branch(po.business_id,po.branch_id))) with check (exists (select 1 from public.purchase_orders po where po.id=purchase_order_id and po.business_id=purchase_order_items.business_id and public.can_operate_branch(po.business_id,po.branch_id)));

drop policy if exists waypoint_sale_adjustments_branch_scope on public.sale_adjustments;
create policy waypoint_sale_adjustments_branch_scope on public.sale_adjustments as restrictive for all to authenticated
using (exists (select 1 from public.sales s where s.id=sale_id and s.business_id=sale_adjustments.business_id and public.can_access_branch(s.business_id,s.branch_id))) with check (exists (select 1 from public.sales s where s.id=sale_id and s.business_id=sale_adjustments.business_id and public.can_access_branch(s.business_id,s.branch_id)));

drop policy if exists waypoint_sale_adjustment_items_branch_scope on public.sale_adjustment_items;
create policy waypoint_sale_adjustment_items_branch_scope on public.sale_adjustment_items as restrictive for all to authenticated
using (exists (select 1 from public.sale_adjustments sa join public.sales s on s.id=sa.sale_id and s.business_id=sa.business_id where sa.id=adjustment_id and sa.business_id=sale_adjustment_items.business_id and public.can_access_branch(s.business_id,s.branch_id))) with check (exists (select 1 from public.sale_adjustments sa join public.sales s on s.id=sa.sale_id and s.business_id=sa.business_id where sa.id=adjustment_id and sa.business_id=sale_adjustment_items.business_id and public.can_access_branch(s.business_id,s.branch_id)));

drop policy if exists waypoint_expenses_branch_scope on public.expenses;
create policy waypoint_expenses_branch_scope on public.expenses as restrictive for all to authenticated
using (branch_id is null or public.can_access_branch(business_id, branch_id))
with check (branch_id is not null and public.can_operate_branch(business_id, branch_id));

drop policy if exists waypoint_expense_receipts_branch_scope on public.expense_receipts;
create policy waypoint_expense_receipts_branch_scope on public.expense_receipts as restrictive for all to authenticated
using (exists (select 1 from public.expenses e where e.id=expense_id and e.business_id=expense_receipts.business_id and (e.branch_id is null or public.can_access_branch(e.business_id,e.branch_id))))
with check (exists (select 1 from public.expenses e where e.id=expense_id and e.business_id=expense_receipts.business_id and (e.branch_id is null or public.can_access_branch(e.business_id,e.branch_id))));

drop policy if exists waypoint_purchase_receipts_branch_scope on public.purchase_receipts;
create policy waypoint_purchase_receipts_branch_scope on public.purchase_receipts as restrictive for all to authenticated
using (exists (select 1 from public.purchase_orders po where po.id=purchase_order_id and po.business_id=purchase_receipts.business_id and public.can_access_branch(po.business_id,po.branch_id))) with check (exists (select 1 from public.purchase_orders po where po.id=purchase_order_id and po.business_id=purchase_receipts.business_id and public.can_operate_branch(po.business_id,po.branch_id)));

-- Choose an assigned active branch for default branch operations.

create or replace function public.workspace_create_product(
 p_business_id uuid,p_name text,p_sku text,p_description text,p_unit_cost numeric,p_selling_price numeric,p_unit_name text,p_opening_quantity numeric,p_reorder_level numeric
) returns uuid language plpgsql security definer set search_path=public as $$
declare v_branch uuid; v_product uuid:=gen_random_uuid();
begin
 if auth.uid() is null or not public.is_business_member(p_business_id) or not public.has_business_permission(p_business_id,'inventory.manage') then raise exception 'Inventory management permission required'; end if;
 select id into v_branch from branches where business_id=p_business_id and status='active' and public.can_access_branch(p_business_id,id) order by created_at limit 1;
 if v_branch is null then raise exception 'Create an active branch before adding products'; end if;
 if not public.can_access_branch(p_business_id,v_branch) then raise exception 'You do not have access to the active branch'; end if;
 if trim(coalesce(p_name,''))='' or p_unit_cost<0 or p_selling_price<0 or p_opening_quantity<0 or p_reorder_level<0 then raise exception 'Check product details and quantities'; end if;
 insert into products(id,business_id,name,sku,description,unit_cost,selling_price,unit_name) values(v_product,p_business_id,trim(p_name),nullif(trim(p_sku),''),nullif(trim(p_description),''),p_unit_cost,p_selling_price,coalesce(nullif(trim(p_unit_name),''),'unit'));
 insert into inventory_records(business_id,branch_id,product_id,quantity_on_hand,reorder_level) values(p_business_id,v_branch,v_product,p_opening_quantity,p_reorder_level);
 if p_opening_quantity>0 then insert into inventory_movements(business_id,branch_id,product_id,movement_type,quantity_delta,notes,created_by) values(p_business_id,v_branch,v_product,'opening',p_opening_quantity,'Opening stock at product setup',auth.uid()); end if;
 return v_product;
end $$;

create or replace function public.workspace_adjust_stock(p_business_id uuid,p_product_id uuid,p_quantity_delta numeric,p_movement_type text,p_notes text default null)
returns void language plpgsql security definer set search_path=public as $$
declare v_branch uuid; v_stock_id uuid;
begin
 if auth.uid() is null or not public.is_business_member(p_business_id) or not public.has_business_permission(p_business_id,'inventory.manage') then raise exception 'Inventory management permission required'; end if;
 if p_quantity_delta=0 or p_movement_type not in ('purchase','adjustment','return','write_off') then raise exception 'Invalid stock movement'; end if;
 select id into v_branch from branches where business_id=p_business_id and status='active' and public.can_access_branch(p_business_id,id) order by created_at limit 1;
 if v_branch is null then raise exception 'No active branch found'; end if;
 if not public.can_access_branch(p_business_id,v_branch) then raise exception 'You do not have access to the active branch'; end if;
 select id into v_stock_id from inventory_records where business_id=p_business_id and branch_id=v_branch and product_id=p_product_id for update;
 if v_stock_id is null then raise exception 'Product stock record not found'; end if;
 if (select quantity_on_hand from inventory_records where id=v_stock_id)+p_quantity_delta<0 then raise exception 'Stock cannot become negative'; end if;
 update inventory_records set quantity_on_hand=quantity_on_hand+p_quantity_delta,updated_at=now() where id=v_stock_id;
 insert into inventory_movements(business_id,branch_id,product_id,movement_type,quantity_delta,notes,created_by) values(p_business_id,v_branch,p_product_id,p_movement_type,p_quantity_delta,nullif(trim(p_notes),''),auth.uid());
end $$;

create or replace function public.workspace_create_purchase_order(
 p_business_id uuid,p_supplier_id uuid,p_expected_date date,p_notes text,p_items jsonb
) returns uuid language plpgsql security definer set search_path=public as $$
declare v_branch uuid; v_id uuid:=gen_random_uuid(); v_number text; v_item jsonb; v_product public.products%rowtype; v_qty numeric; v_cost numeric; v_total numeric:=0;
begin
 if auth.uid() is null or not public.is_business_member(p_business_id) or not public.has_business_permission(p_business_id,'inventory.manage') then raise exception 'Inventory management permission required'; end if;
 if p_supplier_id is not null and not exists(select 1 from public.suppliers where id=p_supplier_id and business_id=p_business_id and status='active') then raise exception 'Choose an active supplier'; end if;
 select id into v_branch from public.branches where business_id=p_business_id and status='active' and public.can_access_branch(p_business_id,id) order by created_at limit 1;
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

create or replace function public.workspace_create_product_for_branch(
 p_business_id uuid,p_branch_id uuid,p_name text,p_sku text,p_description text,p_unit_cost numeric,p_selling_price numeric,p_unit_name text,p_opening_quantity numeric,p_reorder_level numeric
) returns uuid language plpgsql security definer set search_path=public as $$
declare v_branch uuid; v_product uuid:=gen_random_uuid();
begin
 if auth.uid() is null or not public.is_business_member(p_business_id) or not public.has_business_permission(p_business_id,'inventory.manage') then raise exception 'Inventory management permission required'; end if;
 v_branch := p_branch_id;
 if not exists(select 1 from branches where id=v_branch and business_id=p_business_id and status='active') then raise exception 'Selected branch is unavailable'; end if;
 if v_branch is null then raise exception 'Create an active branch before adding products'; end if;
 if not public.can_access_branch(p_business_id,v_branch) then raise exception 'You do not have access to the active branch'; end if;
 if trim(coalesce(p_name,''))='' or p_unit_cost<0 or p_selling_price<0 or p_opening_quantity<0 or p_reorder_level<0 then raise exception 'Check product details and quantities'; end if;
 insert into products(id,business_id,name,sku,description,unit_cost,selling_price,unit_name) values(v_product,p_business_id,trim(p_name),nullif(trim(p_sku),''),nullif(trim(p_description),''),p_unit_cost,p_selling_price,coalesce(nullif(trim(p_unit_name),''),'unit'));
 insert into inventory_records(business_id,branch_id,product_id,quantity_on_hand,reorder_level) values(p_business_id,v_branch,v_product,p_opening_quantity,p_reorder_level);
 if p_opening_quantity>0 then insert into inventory_movements(business_id,branch_id,product_id,movement_type,quantity_delta,notes,created_by) values(p_business_id,v_branch,v_product,'opening',p_opening_quantity,'Opening stock at product setup',auth.uid()); end if;
 return v_product;
end $$;

create or replace function public.workspace_adjust_stock_for_branch(p_business_id uuid,p_branch_id uuid,p_product_id uuid,p_quantity_delta numeric,p_movement_type text,p_notes text default null)
returns void language plpgsql security definer set search_path=public as $$
declare v_branch uuid; v_stock_id uuid;
begin
 if auth.uid() is null or not public.is_business_member(p_business_id) or not public.has_business_permission(p_business_id,'inventory.manage') then raise exception 'Inventory management permission required'; end if;
 if p_quantity_delta=0 or p_movement_type not in ('purchase','adjustment','return','write_off') then raise exception 'Invalid stock movement'; end if;
 v_branch := p_branch_id;
 if not exists(select 1 from branches where id=v_branch and business_id=p_business_id and status='active') then raise exception 'Selected branch is unavailable'; end if;
 if v_branch is null then raise exception 'No active branch found'; end if;
 if not public.can_access_branch(p_business_id,v_branch) then raise exception 'You do not have access to the active branch'; end if;
 select id into v_stock_id from inventory_records where business_id=p_business_id and branch_id=v_branch and product_id=p_product_id for update;
 if v_stock_id is null then raise exception 'Product stock record not found'; end if;
 if (select quantity_on_hand from inventory_records where id=v_stock_id)+p_quantity_delta<0 then raise exception 'Stock cannot become negative'; end if;
 update inventory_records set quantity_on_hand=quantity_on_hand+p_quantity_delta,updated_at=now() where id=v_stock_id;
 insert into inventory_movements(business_id,branch_id,product_id,movement_type,quantity_delta,notes,created_by) values(p_business_id,v_branch,p_product_id,p_movement_type,p_quantity_delta,nullif(trim(p_notes),''),auth.uid());
end $$;

create or replace function public.workspace_create_purchase_order_for_branch(
 p_business_id uuid,p_branch_id uuid,p_supplier_id uuid,p_expected_date date,p_notes text,p_items jsonb
) returns uuid language plpgsql security definer set search_path=public as $$
declare v_branch uuid; v_id uuid:=gen_random_uuid(); v_number text; v_item jsonb; v_product public.products%rowtype; v_qty numeric; v_cost numeric; v_total numeric:=0;
begin
 if auth.uid() is null or not public.is_business_member(p_business_id) or not public.has_business_permission(p_business_id,'inventory.manage') then raise exception 'Inventory management permission required'; end if;
 if p_supplier_id is not null and not exists(select 1 from public.suppliers where id=p_supplier_id and business_id=p_business_id and status='active') then raise exception 'Choose an active supplier'; end if;
 v_branch := p_branch_id;
 if not exists(select 1 from public.branches where id=v_branch and business_id=p_business_id and status='active') then raise exception 'Selected branch is unavailable'; end if;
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
revoke all on function public.workspace_create_product_for_branch(uuid,uuid,text,text,text,numeric,numeric,text,numeric,numeric) from public;
grant execute on function public.workspace_create_product_for_branch(uuid,uuid,text,text,text,numeric,numeric,text,numeric,numeric) to authenticated;
revoke all on function public.workspace_adjust_stock_for_branch(uuid,uuid,uuid,numeric,text,text) from public;
grant execute on function public.workspace_adjust_stock_for_branch(uuid,uuid,uuid,numeric,text,text) to authenticated;
revoke all on function public.workspace_create_purchase_order_for_branch(uuid,uuid,uuid,date,text,jsonb) from public;
grant execute on function public.workspace_create_purchase_order_for_branch(uuid,uuid,uuid,date,text,jsonb) to authenticated;


create or replace function public.workspace_request_sale_adjustment(p_business_id uuid,p_sale_id uuid,p_type text,p_reason text,p_refund_method text,p_items jsonb default '[]'::jsonb)
returns uuid language plpgsql security definer set search_path=public as $$
declare v_sale public.sales%rowtype; v_id uuid:=gen_random_uuid(); v_item jsonb; v_line public.sale_items%rowtype; v_qty numeric; v_amount numeric:=0; v_returned numeric:=0;
begin
 if auth.uid() is null or not public.is_business_member(p_business_id) or not public.has_business_permission(p_business_id,'sales.manage') then raise exception 'Sales management permission required'; end if;
 if p_type not in ('return','refund','void') or length(trim(coalesce(p_reason,'')))<3 then raise exception 'Choose an adjustment type and provide a reason'; end if;
 select * into v_sale from public.sales where id=p_sale_id and business_id=p_business_id for update;
 if not found or v_sale.status<>'completed' then raise exception 'Only completed sales can be adjusted'; end if;
 if not public.can_access_branch(p_business_id,v_sale.branch_id) then raise exception 'Branch access required'; end if;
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

create or replace function public.workspace_review_sale_adjustment(p_business_id uuid,p_adjustment_id uuid,p_approve boolean,p_notes text default null)
returns void language plpgsql security definer set search_path=public as $$
declare v_adj public.sale_adjustments%rowtype; v_sale public.sales%rowtype; v_line public.sale_adjustment_items%rowtype;
begin
 if auth.uid() is null or not public.is_business_member(p_business_id) or not public.has_business_permission(p_business_id,'sales.manage') then raise exception 'Sales management permission required'; end if;
 select * into v_adj from public.sale_adjustments where id=p_adjustment_id and business_id=p_business_id for update;
 if not found or v_adj.status<>'pending' then raise exception 'Adjustment is no longer pending'; end if;
 select * into v_sale from public.sales where id=v_adj.sale_id and business_id=p_business_id for update;
 if not found or not public.can_access_branch(p_business_id,v_sale.branch_id) then raise exception 'Branch access required'; end if;
 if not p_approve then update public.sale_adjustments set status='rejected',reviewed_by=auth.uid(),reviewed_at=now(),notes=nullif(trim(p_notes), '') where id=p_adjustment_id; insert into public.audit_logs(business_id,actor_user_id,action,entity_type,entity_id,metadata) values(p_business_id,auth.uid(),'sale_adjustment.reviewed','sale_adjustment',p_adjustment_id,jsonb_build_object('approved',false,'type',v_adj.adjustment_type)); return; end if;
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

create or replace function public.workspace_checkout(
  p_business_id uuid,
  p_branch_id uuid,
  p_customer_id uuid,
  p_payment_method text,
  p_discount numeric,
  p_items jsonb,
  p_reference text default null
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sale_id uuid := gen_random_uuid();
  v_item jsonb;
  v_product public.products%rowtype;
  v_qty numeric;
  v_price numeric;
  v_discount numeric := greatest(coalesce(p_discount,0),0);
  v_subtotal numeric := 0;
  v_total numeric := 0;
  v_line numeric;
  v_stock numeric;
begin
  if auth.uid() is null or not public.is_business_member(p_business_id) then
    raise exception 'Business workspace access required';
  end if;
  if not public.has_business_permission(p_business_id,'sales.manage') then
    raise exception 'You do not have permission to record sales';
  end if;
  if not public.can_operate_branch(p_business_id,p_branch_id) then
    raise exception 'You do not have access to this branch';
  end if;
  if lower(coalesce(p_payment_method,'')) not in ('cash','gcash','maya','bank_transfer','card','other') then
    raise exception 'Choose a supported payment method';
  end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items)=0 then
    raise exception 'Add at least one product to the sale';
  end if;
  if p_customer_id is not null and not exists(select 1 from customers where id=p_customer_id and business_id=p_business_id) then
    raise exception 'Customer does not belong to this business';
  end if;
  for v_item in select value from jsonb_array_elements(p_items) loop
    select * into v_product from products where id=(v_item->>'product_id')::uuid and business_id=p_business_id and status='active';
    if not found then raise exception 'A selected product is unavailable'; end if;
    v_qty := (v_item->>'quantity')::numeric;
    if v_qty <= 0 then raise exception 'Product quantities must be greater than zero'; end if;
    select quantity_on_hand into v_stock from inventory_records where business_id=p_business_id and branch_id=p_branch_id and product_id=v_product.id for update;
    if v_stock is null then v_stock := 0; end if;
    if v_stock < v_qty then raise exception 'Insufficient stock for % (available: %)',v_product.name,v_stock; end if;
    v_price := coalesce(nullif(v_item->>'unit_price','')::numeric,v_product.selling_price);
    if v_price < 0 then raise exception 'Invalid product price'; end if;
    v_line := v_qty*v_price;
    v_subtotal := v_subtotal+v_line;
  end loop;
  if v_discount > v_subtotal then raise exception 'Discount cannot exceed subtotal'; end if;
  v_total := v_subtotal-v_discount;
  insert into sales(id,business_id,branch_id,customer_id,external_reference,transaction_date,subtotal,discount_amount,total_amount,payment_method)
  values(v_sale_id,p_business_id,p_branch_id,p_customer_id,coalesce(nullif(trim(p_reference),''),'POS-'||upper(substr(replace(v_sale_id::text,'-',''),1,10))),now(),v_subtotal,v_discount,v_total,lower(p_payment_method));
  for v_item in select value from jsonb_array_elements(p_items) loop
    select * into v_product from products where id=(v_item->>'product_id')::uuid and business_id=p_business_id;
    v_qty := (v_item->>'quantity')::numeric;
    v_price := coalesce(nullif(v_item->>'unit_price','')::numeric,v_product.selling_price);
    v_line := v_qty*v_price;
    insert into sale_items(business_id,sale_id,product_id,product_name_snapshot,sku_snapshot,quantity,unit_price,unit_cost_snapshot,discount_amount,line_total)
    values(p_business_id,v_sale_id,v_product.id,v_product.name,v_product.sku,v_qty,v_price,v_product.unit_cost,0,v_line);
    update inventory_records set quantity_on_hand=quantity_on_hand-v_qty,updated_at=now()
    where business_id=p_business_id and branch_id=p_branch_id and product_id=v_product.id;
    insert into inventory_movements(business_id,branch_id,product_id,movement_type,quantity_delta,reference_type,reference_id,notes,created_by)
    values(p_business_id,p_branch_id,v_product.id,'sale',-v_qty,'sale',v_sale_id,'Stock deducted by POS checkout',auth.uid());
  end loop;
  return v_sale_id;
end;
$$;
revoke all on function public.workspace_checkout(uuid,uuid,uuid,text,numeric,jsonb,text) from public;
grant execute on function public.workspace_checkout(uuid,uuid,uuid,text,numeric,jsonb,text) to authenticated;

-- Allow authorized workspace operators to update catalog and records through normal RLS.
-- Existing products_manage, inventory_records_manage, expenses_manage and customers_manage
-- policies remain the source of authorization; no broad policies are added here.

create or replace function public.workspace_create_product(
 p_business_id uuid,p_name text,p_sku text,p_description text,p_unit_cost numeric,p_selling_price numeric,p_unit_name text,p_opening_quantity numeric,p_reorder_level numeric
) returns uuid language plpgsql security definer set search_path=public as $$
declare v_branch uuid; v_product uuid:=gen_random_uuid();
begin
 if auth.uid() is null or not public.is_business_member(p_business_id) or not public.has_business_permission(p_business_id,'inventory.manage') then raise exception 'Inventory management permission required'; end if;
 select id into v_branch from branches where business_id=p_business_id and status='active' order by created_at limit 1;
 if v_branch is null then raise exception 'Create an active branch before adding products'; end if;
 if not public.can_access_branch(p_business_id,v_branch) then raise exception 'You do not have access to the active branch'; end if;
 if trim(coalesce(p_name,''))='' or p_unit_cost<0 or p_selling_price<0 or p_opening_quantity<0 or p_reorder_level<0 then raise exception 'Check product details and quantities'; end if;
 insert into products(id,business_id,name,sku,description,unit_cost,selling_price,unit_name) values(v_product,p_business_id,trim(p_name),nullif(trim(p_sku),''),nullif(trim(p_description),''),p_unit_cost,p_selling_price,coalesce(nullif(trim(p_unit_name),''),'unit'));
 insert into inventory_records(business_id,branch_id,product_id,quantity_on_hand,reorder_level) values(p_business_id,v_branch,v_product,p_opening_quantity,p_reorder_level);
 if p_opening_quantity>0 then insert into inventory_movements(business_id,branch_id,product_id,movement_type,quantity_delta,notes,created_by) values(p_business_id,v_branch,v_product,'opening',p_opening_quantity,'Opening stock at product setup',auth.uid()); end if;
 return v_product;
end $$;

create or replace function public.workspace_receive_purchase_order(p_business_id uuid,p_order_id uuid,p_items jsonb,p_notes text default null)
returns void language plpgsql security definer set search_path=public as $$
declare v_order public.purchase_orders%rowtype; v_item jsonb; v_line public.purchase_order_items%rowtype; v_qty numeric;
begin
 if auth.uid() is null or not public.is_business_member(p_business_id) or not public.has_business_permission(p_business_id,'inventory.manage') then raise exception 'Inventory management permission required'; end if;
 select * into v_order from public.purchase_orders where id=p_order_id and business_id=p_business_id for update;
 if not found or v_order.status in ('cancelled','received') then raise exception 'Purchase order cannot be received'; end if;
 if not public.can_operate_branch(p_business_id,v_order.branch_id) then raise exception 'Branch access required'; end if;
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

commit;
