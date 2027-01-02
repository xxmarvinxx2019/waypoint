import { redirect } from 'next/navigation';
import { cookies } from 'next/headers';
import { getWorkspaceAccess, getAccessibleBranches, can } from '@/lib/workspace/access';
import { ReportCenter } from '@/components/workspace/report-center';

const TZ='Asia/Manila';
const dateKey=(d:Date)=>new Intl.DateTimeFormat('en-CA',{timeZone:TZ,year:'numeric',month:'2-digit',day:'2-digit'}).format(d);
const shift=(s:string,n:number)=>{const [y,m,d]=s.split('-').map(Number);const x=new Date(Date.UTC(y,m-1,d+n));return `${x.getUTCFullYear()}-${String(x.getUTCMonth()+1).padStart(2,'0')}-${String(x.getUTCDate()).padStart(2,'0')}`};
const iso=(s:string)=>new Date(`${s}T00:00:00+08:00`).toISOString();

export default async function ReportsPage(){
 const access=await getWorkspaceAccess();if(!access)redirect('/login');
 if(!(access.roleKey==='owner'||can(access,'reports.view')||can(access,'reports.export')))redirect('/dashboard/no-access');
 const db=access.db,businessId=access.businessId;
 const [{data:business},branches,cookieStore]=await Promise.all([
  db.from('businesses').select('name,currency_code').eq('id',businessId).single(),
  getAccessibleBranches(access),cookies()
 ]);
 const requestedBranch=cookieStore.get('waypoint_branch_id')?.value||'';
 const selected=branches.find((b:any)=>b.id===requestedBranch);
 const visibleIds=branches.map((b:any)=>b.id);
 const today=dateKey(new Date()),from=shift(today,-364),to=shift(today,1);
 const branchFilter=(q:any)=>q.or(`branch_id.is.null,branch_id.in.(${visibleIds.join(',')})`);
 const [salesR,expensesR,stockR,customersR]=await Promise.all([
  visibleIds.length?branchFilter(db.from('sales').select('id,branch_id,external_reference,transaction_date,total_amount,subtotal,payment_method').eq('business_id',businessId).gte('transaction_date',iso(from)).lt('transaction_date',iso(to))).order('transaction_date',{ascending:false}).limit(10000):Promise.resolve({data:[] as any[]}),
  visibleIds.length?branchFilter(db.from('expenses').select('id,branch_id,expense_date,category,description,amount,payment_method,status').eq('business_id',businessId).gte('expense_date',from).lt('expense_date',to)).order('expense_date',{ascending:false}).limit(10000):Promise.resolve({data:[] as any[]}),
  visibleIds.length?db.from('inventory_records').select('id,branch_id,product_id,quantity_on_hand,reorder_level,updated_at,products(name,sku,unit_cost,selling_price,status)').eq('business_id',businessId).in('branch_id',visibleIds).limit(10000):Promise.resolve({data:[] as any[]}),
  db.from('customers').select('id,name,email,phone,status,created_at').eq('business_id',businessId).order('created_at',{ascending:false}).limit(10000)
 ]);
 const sales=salesR.data||[],saleIds=sales.map((x:any)=>x.id);
 const {data:items}=saleIds.length?await db.from('sale_items').select('sale_id,product_name_snapshot,quantity,unit_price,unit_cost_snapshot,line_total,discount_amount').eq('business_id',businessId).in('sale_id',saleIds).limit(30000):{data:[] as any[]};
 const branchNames=Object.fromEntries(branches.map((b:any)=>[b.id,b.name]));
 const data={businessName:business?.name||'Business workspace',currency:business?.currency_code||'PHP',selectedBranch:selected?.name||null,selectedBranchId:selected?.id||null,branches:branches.map((b:any)=>({id:b.id,name:b.name})),periodStart:from,periodEnd:today,
  sales:sales.map((x:any)=>({...x,branch_name:branchNames[x.branch_id]||'Business-wide'})),saleItems:items||[],
  expenses:(expensesR.data||[]).map((x:any)=>({...x,branch_name:branchNames[x.branch_id]||'Business-wide'})),
  inventory:(stockR.data||[]).map((x:any)=>{const p=Array.isArray(x.products)?x.products[0]:x.products;return {...x,product_name:p?.name||'Unknown product',sku:p?.sku||'',unit_cost:Number(p?.unit_cost||0),selling_price:Number(p?.selling_price||0),product_status:p?.status||'active',branch_name:branchNames[x.branch_id]||'Unknown branch'}}),customers:customersR.data||[]};
 return <ReportCenter data={data}/>;
}
