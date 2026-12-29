-- Allow the stock-adjustment permission that the application UI/API already recognizes.
-- The destination branch is still checked against the authenticated member's branch access.
create or replace function public.workspace_adjust_stock_for_branch(
 p_business_id uuid,
 p_branch_id uuid,
 p_product_id uuid,
 p_quantity_delta numeric,
 p_movement_type text,
 p_notes text default null
)
returns void
language plpgsql
security definer
set search_path=public
as $$
declare
 v_branch uuid;
 v_stock_id uuid;
begin
 if auth.uid() is null
    or not public.is_business_member(p_business_id)
    or not (
      public.has_business_permission(p_business_id,'inventory.manage')
      or public.has_business_permission(p_business_id,'inventory.adjust')
    ) then
   raise exception 'Inventory adjustment permission required';
 end if;

 if p_quantity_delta=0 or p_movement_type not in ('purchase','adjustment','return','write_off') then
   raise exception 'Invalid stock movement';
 end if;

 v_branch := p_branch_id;
 if not exists(
   select 1 from branches
   where id=v_branch and business_id=p_business_id and status='active'
 ) then
   raise exception 'Selected branch is unavailable';
 end if;
 if v_branch is null then
   raise exception 'No active branch found';
 end if;
 if not public.can_access_branch(p_business_id,v_branch) then
   raise exception 'You do not have access to the active branch';
 end if;

 select id into v_stock_id
 from inventory_records
 where business_id=p_business_id and branch_id=v_branch and product_id=p_product_id
 for update;
 if v_stock_id is null then
   raise exception 'Product stock record not found';
 end if;
 if (select quantity_on_hand from inventory_records where id=v_stock_id)+p_quantity_delta<0 then
   raise exception 'Stock cannot become negative';
 end if;

 update inventory_records
 set quantity_on_hand=quantity_on_hand+p_quantity_delta,updated_at=now()
 where id=v_stock_id;

 insert into inventory_movements(
   business_id,branch_id,product_id,movement_type,quantity_delta,notes,created_by
 ) values(
   p_business_id,v_branch,p_product_id,p_movement_type,p_quantity_delta,
   nullif(trim(p_notes),''),auth.uid()
 );
end;
$$;

revoke all on function public.workspace_adjust_stock_for_branch(uuid,uuid,uuid,numeric,text,text) from public;
grant execute on function public.workspace_adjust_stock_for_branch(uuid,uuid,uuid,numeric,text,text) to authenticated;
