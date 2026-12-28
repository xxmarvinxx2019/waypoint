-- Waypoint permission catalogue and module enforcement alignment.
-- Adds missing supplier/purchasing permission keys, aligns standard-role defaults,
-- and enforces the same module-specific permissions in APIs, RPCs, and RLS.
begin;

-- Keep the permission catalogue as the single source of truth.
insert into public.permissions(permission_key)
select v.permission_key
from (values
  ('suppliers.view'),
  ('suppliers.manage'),
  ('purchasing.view'),
  ('purchasing.manage'),
  ('purchasing.approve'),
  ('purchasing.receive'),
  ('products.view'),
  ('products.manage'),
  ('inventory.view'),
  ('inventory.manage'),
  ('inventory.adjust'),
  ('automations.view'),
  ('automations.manage'),
  ('reports.view')
) as v(permission_key)
where not exists (
  select 1 from public.permissions p where p.permission_key = v.permission_key
);

-- New standard permissions are additive: preserve any existing custom grants.
-- Administrators receive all non-sensitive permissions; Manager gets operational
-- supplier/purchasing capabilities but not purchase approval authority.
insert into public.role_permissions(role_id, permission_id)
select r.id, p.id
from public.roles r
join public.permissions p on (
  r.role_key = 'administrator'
  or (r.role_key = 'manager' and p.permission_key in (
    'suppliers.view','suppliers.manage',
    'purchasing.view','purchasing.manage','purchasing.receive',
    'products.view','inventory.view'
  ))
)
where r.role_key in ('administrator','manager')
  and p.permission_key in (
    'suppliers.view','suppliers.manage',
    'purchasing.view','purchasing.manage','purchasing.approve','purchasing.receive',
    'products.view','products.manage','inventory.view','inventory.manage','inventory.adjust',
    'automations.view','automations.manage','reports.view'
  )
on conflict do nothing;

-- Suppliers: view and manage are independent capabilities.
drop policy if exists waypoint_suppliers_permission_select_allow on public.suppliers;
create policy waypoint_suppliers_permission_select_allow on public.suppliers for select to authenticated
using (public.is_business_member(business_id) and (public.has_business_permission(business_id,'suppliers.view') or public.has_business_permission(business_id,'suppliers.manage')));

drop policy if exists waypoint_suppliers_permission_select on public.suppliers;
create policy waypoint_suppliers_permission_select on public.suppliers as restrictive
for select to authenticated
using (
  public.is_business_member(business_id)
  and (
    public.has_business_permission(business_id,'suppliers.view')
    or public.has_business_permission(business_id,'suppliers.manage')
  )
);

drop policy if exists waypoint_suppliers_permission_insert_allow on public.suppliers;
create policy waypoint_suppliers_permission_insert_allow on public.suppliers for insert to authenticated
with check (public.is_business_member(business_id) and public.has_business_permission(business_id,'suppliers.manage'));

drop policy if exists waypoint_suppliers_permission_insert on public.suppliers;
create policy waypoint_suppliers_permission_insert on public.suppliers as restrictive
for insert to authenticated
with check (
  public.is_business_member(business_id)
  and public.has_business_permission(business_id,'suppliers.manage')
);

drop policy if exists waypoint_suppliers_permission_update_allow on public.suppliers;
create policy waypoint_suppliers_permission_update_allow on public.suppliers for update to authenticated
using (public.is_business_member(business_id) and public.has_business_permission(business_id,'suppliers.manage'))
with check (public.is_business_member(business_id) and public.has_business_permission(business_id,'suppliers.manage'));

drop policy if exists waypoint_suppliers_permission_update on public.suppliers;
create policy waypoint_suppliers_permission_update on public.suppliers as restrictive
for update to authenticated
using (
  public.is_business_member(business_id)
  and public.has_business_permission(business_id,'suppliers.manage')
)
with check (
  public.is_business_member(business_id)
  and public.has_business_permission(business_id,'suppliers.manage')
);

drop policy if exists waypoint_suppliers_permission_delete_allow on public.suppliers;
create policy waypoint_suppliers_permission_delete_allow on public.suppliers for delete to authenticated
using (public.is_business_member(business_id) and public.has_business_permission(business_id,'suppliers.manage'));

drop policy if exists waypoint_suppliers_permission_delete on public.suppliers;
create policy waypoint_suppliers_permission_delete on public.suppliers as restrictive
for delete to authenticated
using (
  public.is_business_member(business_id)
  and public.has_business_permission(business_id,'suppliers.manage')
);

-- Purchasing read access is available to viewers, managers, and receiving staff.
-- Creating/modifying orders requires purchasing.manage. Receiving is separate.
drop policy if exists waypoint_purchase_orders_permission_select_allow on public.purchase_orders;
create policy waypoint_purchase_orders_permission_select_allow on public.purchase_orders for select to authenticated
using (public.is_business_member(business_id) and (
  public.has_business_permission(business_id,'purchasing.view')
  or public.has_business_permission(business_id,'purchasing.manage')
  or public.has_business_permission(business_id,'purchasing.receive')
  or public.has_business_permission(business_id,'purchasing.approve')
));

drop policy if exists waypoint_purchase_orders_permission_select on public.purchase_orders;
create policy waypoint_purchase_orders_permission_select on public.purchase_orders as restrictive
for select to authenticated
using (
  public.is_business_member(business_id)
  and (
    public.has_business_permission(business_id,'purchasing.view')
    or public.has_business_permission(business_id,'purchasing.manage')
    or public.has_business_permission(business_id,'purchasing.receive')
    or public.has_business_permission(business_id,'purchasing.approve')
  )
);

drop policy if exists waypoint_purchase_orders_permission_insert_allow on public.purchase_orders;
create policy waypoint_purchase_orders_permission_insert_allow on public.purchase_orders for insert to authenticated
with check (public.is_business_member(business_id) and public.has_business_permission(business_id,'purchasing.manage'));

drop policy if exists waypoint_purchase_orders_permission_insert on public.purchase_orders;
create policy waypoint_purchase_orders_permission_insert on public.purchase_orders as restrictive
for insert to authenticated
with check (
  public.is_business_member(business_id)
  and public.has_business_permission(business_id,'purchasing.manage')
);

drop policy if exists waypoint_purchase_orders_permission_update_allow on public.purchase_orders;
create policy waypoint_purchase_orders_permission_update_allow on public.purchase_orders for update to authenticated
using (public.is_business_member(business_id) and (
  public.has_business_permission(business_id,'purchasing.manage')
  or public.has_business_permission(business_id,'purchasing.receive')
  or public.has_business_permission(business_id,'purchasing.approve')
))
with check (public.is_business_member(business_id) and (
  public.has_business_permission(business_id,'purchasing.manage')
  or public.has_business_permission(business_id,'purchasing.receive')
  or public.has_business_permission(business_id,'purchasing.approve')
));

drop policy if exists waypoint_purchase_orders_permission_update on public.purchase_orders;
create policy waypoint_purchase_orders_permission_update on public.purchase_orders as restrictive
for update to authenticated
using (
  public.is_business_member(business_id)
  and (
    public.has_business_permission(business_id,'purchasing.manage')
    or public.has_business_permission(business_id,'purchasing.receive')
    or public.has_business_permission(business_id,'purchasing.approve')
  )
)
with check (
  public.is_business_member(business_id)
  and (
    public.has_business_permission(business_id,'purchasing.manage')
    or public.has_business_permission(business_id,'purchasing.receive')
    or public.has_business_permission(business_id,'purchasing.approve')
  )
);

drop policy if exists waypoint_purchase_order_items_permission_select_allow on public.purchase_order_items;
create policy waypoint_purchase_order_items_permission_select_allow on public.purchase_order_items for select to authenticated
using (public.is_business_member(business_id) and exists (
  select 1 from public.purchase_orders po where po.id = purchase_order_id and po.business_id = purchase_order_items.business_id
  and (public.has_business_permission(po.business_id,'purchasing.view') or public.has_business_permission(po.business_id,'purchasing.manage') or public.has_business_permission(po.business_id,'purchasing.receive') or public.has_business_permission(po.business_id,'purchasing.approve'))
));

drop policy if exists waypoint_purchase_order_items_permission_select on public.purchase_order_items;
create policy waypoint_purchase_order_items_permission_select on public.purchase_order_items as restrictive
for select to authenticated
using (
  public.is_business_member(business_id)
  and exists (
    select 1 from public.purchase_orders po
    where po.id = purchase_order_id and po.business_id = purchase_order_items.business_id
      and (
        public.has_business_permission(po.business_id,'purchasing.view')
        or public.has_business_permission(po.business_id,'purchasing.manage')
        or public.has_business_permission(po.business_id,'purchasing.receive')
        or public.has_business_permission(po.business_id,'purchasing.approve')
      )
  )
);

drop policy if exists waypoint_purchase_order_items_permission_insert_allow on public.purchase_order_items;
create policy waypoint_purchase_order_items_permission_insert_allow on public.purchase_order_items for insert to authenticated
with check (public.is_business_member(business_id) and public.has_business_permission(business_id,'purchasing.manage'));

drop policy if exists waypoint_purchase_order_items_permission_insert on public.purchase_order_items;
create policy waypoint_purchase_order_items_permission_insert on public.purchase_order_items as restrictive
for insert to authenticated
with check (
  public.is_business_member(business_id)
  and public.has_business_permission(business_id,'purchasing.manage')
);

drop policy if exists waypoint_purchase_order_items_permission_update_allow on public.purchase_order_items;
create policy waypoint_purchase_order_items_permission_update_allow on public.purchase_order_items for update to authenticated
using (public.is_business_member(business_id) and (public.has_business_permission(business_id,'purchasing.manage') or public.has_business_permission(business_id,'purchasing.receive')))
with check (public.is_business_member(business_id) and (public.has_business_permission(business_id,'purchasing.manage') or public.has_business_permission(business_id,'purchasing.receive')));

drop policy if exists waypoint_purchase_order_items_permission_update on public.purchase_order_items;
create policy waypoint_purchase_order_items_permission_update on public.purchase_order_items as restrictive
for update to authenticated
using (
  public.is_business_member(business_id)
  and (
    public.has_business_permission(business_id,'purchasing.manage')
    or public.has_business_permission(business_id,'purchasing.receive')
  )
)
with check (
  public.is_business_member(business_id)
  and (
    public.has_business_permission(business_id,'purchasing.manage')
    or public.has_business_permission(business_id,'purchasing.receive')
  )
);

drop policy if exists waypoint_purchase_receipts_permission_select_allow on public.purchase_receipts;
create policy waypoint_purchase_receipts_permission_select_allow on public.purchase_receipts for select to authenticated
using (public.is_business_member(business_id) and (public.has_business_permission(business_id,'purchasing.view') or public.has_business_permission(business_id,'purchasing.manage') or public.has_business_permission(business_id,'purchasing.receive') or public.has_business_permission(business_id,'purchasing.approve')));

drop policy if exists waypoint_purchase_receipts_permission_select on public.purchase_receipts;
create policy waypoint_purchase_receipts_permission_select on public.purchase_receipts as restrictive
for select to authenticated
using (
  public.is_business_member(business_id)
  and (
    public.has_business_permission(business_id,'purchasing.view')
    or public.has_business_permission(business_id,'purchasing.manage')
    or public.has_business_permission(business_id,'purchasing.receive')
    or public.has_business_permission(business_id,'purchasing.approve')
  )
);

drop policy if exists purchase_receipts_member_insert on public.purchase_receipts;
drop policy if exists waypoint_purchase_receipts_permission_insert_allow on public.purchase_receipts;
create policy waypoint_purchase_receipts_permission_insert_allow on public.purchase_receipts for insert to authenticated
with check (public.is_business_member(business_id) and public.has_business_permission(business_id,'purchasing.receive'));

drop policy if exists waypoint_purchase_receipts_permission_insert on public.purchase_receipts;
create policy waypoint_purchase_receipts_permission_insert on public.purchase_receipts as restrictive
for insert to authenticated
with check (
  public.is_business_member(business_id)
  and public.has_business_permission(business_id,'purchasing.receive')
);

-- Keep supplier updates away from the legacy inventory.manage gate.
drop policy if exists suppliers_member_update on public.suppliers;

-- Purchase-order creation: require purchasing.manage, not inventory.manage.
create or replace function public.workspace_create_purchase_order(
 p_business_id uuid,p_supplier_id uuid,p_expected_date date,p_notes text,p_items jsonb
) returns uuid language plpgsql security definer set search_path=public as $$
declare v_branch uuid; v_id uuid:=gen_random_uuid(); v_number text; v_item jsonb; v_product public.products%rowtype; v_qty numeric; v_cost numeric; v_total numeric:=0;
begin
 if auth.uid() is null or not public.is_business_member(p_business_id) or not public.has_business_permission(p_business_id,'purchasing.manage') then raise exception 'Purchasing management permission required'; end if;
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

revoke all on function public.workspace_create_purchase_order(uuid,uuid,date,text,jsonb) from public;
grant execute on function public.workspace_create_purchase_order(uuid,uuid,date,text,jsonb) to authenticated;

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
 insert into public.audit_logs(business_id,actor_user_id,action,entity_type,entity_id,metadata)
 values(p_business_id,auth.uid(),'purchase_order.created','purchase_order',v_id,jsonb_build_object('order_number',v_number,'total_amount',v_total));
 return v_id;
end $$;
revoke all on function public.workspace_create_purchase_order_for_branch(uuid,uuid,uuid,date,text,jsonb) from public;
grant execute on function public.workspace_create_purchase_order_for_branch(uuid,uuid,uuid,date,text,jsonb) to authenticated;

-- Receiving a purchase order requires the dedicated purchasing.receive permission.
create or replace function public.workspace_receive_purchase_order(p_business_id uuid,p_order_id uuid,p_items jsonb,p_notes text default null)
returns void language plpgsql security definer set search_path=public as $$
declare v_order public.purchase_orders%rowtype; v_item jsonb; v_line public.purchase_order_items%rowtype; v_qty numeric;
begin
 if auth.uid() is null or not public.is_business_member(p_business_id) or not public.has_business_permission(p_business_id,'purchasing.receive') then raise exception 'Purchase receiving permission required'; end if;
 select * into v_order from public.purchase_orders where id=p_order_id and business_id=p_business_id for update;
 if not found or v_order.status in ('cancelled','received') then raise exception 'Purchase order cannot be received'; end if;
 if not public.can_operate_branch(p_business_id,v_order.branch_id) then raise exception 'Branch access required'; end if;
 if jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items)=0 then raise exception 'Select at least one purchase-order item to receive'; end if;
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
 update public.purchase_orders po
 set status=case when not exists(select 1 from public.purchase_order_items i where i.purchase_order_id=p_order_id and i.quantity_received<i.quantity_ordered) then 'received' else 'partially_received' end,
     updated_at=now()
 where po.id=p_order_id;
 insert into public.audit_logs(business_id,actor_user_id,action,entity_type,entity_id,metadata)
 values(p_business_id,auth.uid(),'purchase_order.received','purchase_order',p_order_id,jsonb_build_object('received_lines',jsonb_array_length(p_items)));
end $$;
revoke all on function public.workspace_receive_purchase_order(uuid,uuid,jsonb,text) from public;
grant execute on function public.workspace_receive_purchase_order(uuid,uuid,jsonb,text) to authenticated;

commit;
