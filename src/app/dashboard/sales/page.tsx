import {redirect} from 'next/navigation';
import {PosWorkspace} from '@/components/workspace/pos-workspace';
import {getWorkspaceAccess,getAccessibleBranches} from '@/lib/workspace/access';
import {cookies} from 'next/headers';
export default async function SalesPage(){
 const access=await getWorkspaceAccess();
 if(!access)redirect('/login');
 const db=access.db;
 const branches=await getAccessibleBranches(access);
 const cookieStore=await cookies();
 const requestedBranch=cookieStore.get('waypoint_branch_id')?.value||'';
 const branch=branches.find((item:any)=>item.id===requestedBranch)||branches[0];
 if(!branch)redirect('/dashboard/team?notice=branch-assignment-required');
 const [p,stock,c,s]=await Promise.all([
  db.from('products').select('id,name,sku,barcode,selling_price,unit_cost').eq('business_id',access.businessId).eq('status','active').order('name').limit(1000),
  db.from('inventory_records').select('product_id,quantity_on_hand,reorder_level').eq('business_id',access.businessId).eq('branch_id',branch.id).gt('quantity_on_hand',0).limit(2000),
  db.from('customers').select('id,name').eq('business_id',access.businessId).eq('status','active').order('name').limit(500),
  db.from('sales').select('id,external_reference,transaction_date,total_amount,payment_method,status').eq('business_id',access.businessId).eq('branch_id',branch.id).order('transaction_date',{ascending:false}).limit(30)
 ]);
 const stockByProduct=new Map((stock.data||[]).map(row=>[row.product_id,row]));
 const sellable=(p.data||[]).flatMap(product=>{const row=stockByProduct.get(product.id);if(!row||Number(row.quantity_on_hand)<=0)return[];return [{...product,quantity_on_hand:Number(row.quantity_on_hand),reorder_level:Number(row.reorder_level||0)}]});
 return <PosWorkspace products={sellable} catalogProductCount={(p.data||[]).length} customers={c.data||[]} sales={s.data||[]} branchName={branch.name||'Main Branch'}/>;
}
