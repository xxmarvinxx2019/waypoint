-- Align supplier and purchasing permissions across the catalogue, UI, APIs and database RPCs.
begin;

insert into public.permissions(permission_key) values
 ('suppliers.view'),('suppliers.manage'),
 ('purchasing.view'),('purchasing.manage'),('purchasing.approve'),('purchasing.receive')
on conflict (permission_key) do nothing;

-- Align existing row-level policies with the new dedicated permissions.
drop policy if exists suppliers_member_update on public.suppliers;
create policy suppliers_member_update on public.suppliers for update to authenticated
using (public.is_business_member(business_id) and public.has_business_permission(business_id,'suppliers.manage'))
with check (public.is_business_member(business_id) and public.has_business_permission(business_id,'suppliers.manage'));

drop policy if exists purchase_receipts_member_insert on public.purchase_receipts;
create policy purchase_receipts_member_insert on public.purchase_receipts for insert to authenticated
with check (public.is_business_member(business_id) and public.has_business_permission(business_id,'purchasing.receive'));

-- Managers can maintain suppliers and purchase orders and receive deliveries.
-- Approval remains a separate privilege and is not granted by default.
insert into public.role_permissions(role_id, permission_id)
select r.id, p.id
from public.roles r
cross join public.permissions p
where r.role_key='manager'
  and p.permission_key in ('suppliers.view','suppliers.manage','purchasing.view','purchasing.manage','purchasing.receive')
on conflict do nothing;

-- Apply the same least-privilege defaults to Manager roles created in the future.
create or replace function public.waypoint_seed_manager_supplier_purchasing_permissions()
returns trigger language plpgsql security definer set search_path=public as $$
begin
  if new.role_key='manager' then
    insert into public.role_permissions(role_id,permission_id)
    select new.id,p.id from public.permissions p
    where p.permission_key in ('suppliers.view','suppliers.manage','purchasing.view','purchasing.manage','purchasing.receive')
    on conflict do nothing;
  end if;
  return new;
end;
$$;

drop trigger if exists waypoint_seed_manager_supplier_purchasing_permissions on public.roles;
create trigger waypoint_seed_manager_supplier_purchasing_permissions
after insert on public.roles
for each row execute function public.waypoint_seed_manager_supplier_purchasing_permissions();

create or replace function public.workspace_create_purchase_order_for_branch(
 p_business_id uuid,p_branch_id uuid,p_supplier_id uuid,p_expected_date date,p_notes text,p_items jsonb
) returns uuid language plpgsql security definer set search_path=public as $$
declare v_branch uuid; v_id uuid:=gen_random_uuid(); v_number text; v_item jsonb; v_product public.products%rowtype; v_qty numeric; v_cost numeric; v_total numeric:=0;
begin
 if auth.uid() is null or not public.is_business_member(p_business_id) or not public.has_business_permission(p_business_id,'purchasing.manage') then raise exception 'Purchasing management permission required'; end if;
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
revoke all on function public.workspace_create_purchase_order_for_branch(uuid,uuid,uuid,date,text,jsonb) from public;
grant execute on function public.workspace_create_purchase_order_for_branch(uuid,uuid,uuid,date,text,jsonb) to authenticated;

create or replace function public.workspace_receive_purchase_order(p_business_id uuid,p_order_id uuid,p_items jsonb,p_notes text default null)
returns void language plpgsql security definer set search_path=public as $$
declare v_order public.purchase_orders%rowtype; v_item jsonb; v_line public.purchase_order_items%rowtype; v_qty numeric;
begin
 if auth.uid() is null or not public.is_business_member(p_business_id) or not public.has_business_permission(p_business_id,'purchasing.receive') then raise exception 'Purchase receiving permission required'; end if;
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
revoke all on function public.workspace_receive_purchase_order(uuid,uuid,jsonb,text) from public;
grant execute on function public.workspace_receive_purchase_order(uuid,uuid,jsonb,text) to authenticated;

commit;
