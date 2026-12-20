-- Waypoint daily operations: atomic POS checkout + stock movement.
-- Run once after the existing Waypoint schema and manual-entry migrations.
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
  if not public.can_access_branch(p_business_id,p_branch_id) then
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
revoke all on function public.workspace_create_product(uuid,text,text,text,numeric,numeric,text,numeric,numeric) from public;
grant execute on function public.workspace_create_product(uuid,text,text,text,numeric,numeric,text,numeric,numeric) to authenticated;

create or replace function public.workspace_adjust_stock(p_business_id uuid,p_product_id uuid,p_quantity_delta numeric,p_movement_type text,p_notes text default null)
returns void language plpgsql security definer set search_path=public as $$
declare v_branch uuid; v_stock_id uuid;
begin
 if auth.uid() is null or not public.is_business_member(p_business_id) or not public.has_business_permission(p_business_id,'inventory.manage') then raise exception 'Inventory management permission required'; end if;
 if p_quantity_delta=0 or p_movement_type not in ('purchase','adjustment','return','write_off') then raise exception 'Invalid stock movement'; end if;
 select id into v_branch from branches where business_id=p_business_id and status='active' order by created_at limit 1;
 if v_branch is null then raise exception 'No active branch found'; end if;
 if not public.can_access_branch(p_business_id,v_branch) then raise exception 'You do not have access to the active branch'; end if;
 select id into v_stock_id from inventory_records where business_id=p_business_id and branch_id=v_branch and product_id=p_product_id for update;
 if v_stock_id is null then raise exception 'Product stock record not found'; end if;
 if (select quantity_on_hand from inventory_records where id=v_stock_id)+p_quantity_delta<0 then raise exception 'Stock cannot become negative'; end if;
 update inventory_records set quantity_on_hand=quantity_on_hand+p_quantity_delta,updated_at=now() where id=v_stock_id;
 insert into inventory_movements(business_id,branch_id,product_id,movement_type,quantity_delta,notes,created_by) values(p_business_id,v_branch,p_product_id,p_movement_type,p_quantity_delta,nullif(trim(p_notes),''),auth.uid());
end $$;
revoke all on function public.workspace_adjust_stock(uuid,uuid,numeric,text,text) from public;
grant execute on function public.workspace_adjust_stock(uuid,uuid,numeric,text,text) to authenticated;
