import {redirect} from 'next/navigation';
import {InventoryWorkspace} from '@/components/workspace/inventory-workspace';
import {getWorkspaceAccess,getAccessibleBranches,can} from '@/lib/workspace/access';
import {cookies} from 'next/headers';

type SearchParams = { page?: string; pageSize?: string; q?: string; status?: string };
export default async function InventoryPage({searchParams}:{searchParams:Promise<SearchParams>}) {
  const params=await searchParams;
  const page=Math.max(1,Number(params.page)||1);
  const pageSize=[10,25,50,100].includes(Number(params.pageSize))?Number(params.pageSize):25;
  const query=(params.q||'').trim().slice(0,100);
  const status=['all','active','archived'].includes(params.status||'all')?params.status||'all':'all';
  const access=await getWorkspaceAccess();
  if(!access)redirect('/login');
  const db=access.db;
  const branches=await getAccessibleBranches(access);
  const cookieStore=await cookies();
  const requestedBranch=cookieStore.get('waypoint_branch_id')?.value||'';
  const selectedBranch=branches.find((branch:any)=>branch.id===requestedBranch);
  const visibleBranchIds=selectedBranch?[selectedBranch.id]:branches.map((branch:any)=>branch.id);
  if(!visibleBranchIds.length)redirect('/dashboard/team?notice=branch-assignment-required');
  let productsQuery=db.from('products').select('id,name,sku,barcode,unit_cost,selling_price,unit_name,status',{count:'exact'}).eq('business_id',access.businessId);
  if(status==='active') productsQuery=productsQuery.eq('status','active');
  if(status==='archived') productsQuery=productsQuery.neq('status','active');
  if(query) productsQuery=productsQuery.or(`name.ilike.%${query.replace(/[%_,]/g,' ')}%,sku.ilike.%${query.replace(/[%_,]/g,' ')}%,barcode.ilike.%${query.replace(/[%_,]/g,' ')}%`);
  const from=(page-1)*pageSize;
  const {data:p,count,error}=await productsQuery.order('name',{ascending:true}).order('id',{ascending:true}).range(from,from+pageSize-1);
  if(error) throw new Error(`Unable to load inventory: ${error.message}`);
  const products=p||[];
  const ids=products.map(x=>x.id);
  const {data:s,error:stockError}=ids.length?await db.from('inventory_records').select('id,product_id,quantity_on_hand,reorder_level,branch_id').eq('business_id',access.businessId).in('product_id',ids).in('branch_id',visibleBranchIds):{data:[],error:null};
  if(stockError) throw new Error(`Unable to load stock balances: ${stockError.message}`);
  const total=count||0;
  return <InventoryWorkspace
    products={products}
    stocks={s||[]}
    page={page}
    pageSize={pageSize}
    total={total}
    query={query}
    status={status}
    canManageProducts={can(access,'products.manage')}
    canAdjustInventory={can(access,'inventory.adjust') || can(access,'inventory.manage')}
    branches={branches.map((branch:any)=>({id:branch.id,name:branch.name,code:branch.code||null}))}
    selectedBranchId={selectedBranch?.id || (branches.length===1 ? branches[0].id : '')}
  />;
}
