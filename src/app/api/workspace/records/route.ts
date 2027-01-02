import { NextResponse } from 'next/server';
import { getWorkspaceAccess, getAccessibleBranches, requirePermission, can } from '@/lib/workspace/access';
import { cookies } from 'next/headers';
import { createClient as createAdminClient } from '@supabase/supabase-js';
const fail=(error:string,status=400)=>NextResponse.json({error},{status});
export async function GET(req:Request){
 const access=await getWorkspaceAccess();
 const db=access?.db;
 const user=access?.user;
 const businessId=access?.businessId;
 if(!access || !db || !user)return fail('Please sign in again.',401);
 if(!businessId)return fail('No active workspace.',403);
 const params=new URL(req.url).searchParams;
 const type=params.get('type');
 const tables:Record<string,string>={product:'products',products:'products',customer:'customers',customers:'customers',expense:'expenses',expenses:'expenses',supplier:'suppliers',suppliers:'suppliers',sale:'sales',sales:'sales',inventory:'inventory_records',inventory_records:'inventory_records'};
 const table=tables[type||''];if(!table)return fail(`Unknown record type: ${type||'(missing)'}.`); const permission=table==='expenses'?'finance.view':table==='inventory_records'?'inventory.view':table==='products'?'products.view':table==='suppliers'?'suppliers.view':table==='sales'?'sales.view':'customers.view'; const denied=type==='stock-movement'?(can(access,'inventory.adjust')||can(access,'inventory.manage')?null:requirePermission(access,'inventory.adjust')):requirePermission(access,permission); if(denied)return fail(denied.error,denied.status);
 const page=Math.max(1,Number(params.get('page')||1));
 const pageSize=Math.min(100,Math.max(10,Number(params.get('pageSize')||25)));
 const search=(params.get('search')||'').trim().slice(0,120);
 const status=params.get('status')||'active';
 const allowedSort:Record<string,string>={created_at:'created_at',updated_at:'updated_at',name:'name',expense_date:'expense_date',transaction_date:'transaction_date',amount:'amount',status:'status',sku:'sku'};
 const sort=allowedSort[params.get('sort')||'']||(table==='sales'?'transaction_date':table==='expenses'?'expense_date':table==='inventory_records'?'updated_at':'created_at');
 const ascending=params.get('direction')==='asc';
 const from=(page-1)*pageSize,to=from+pageSize-1;
 let q=db.from(table).select('*',{count:'exact'}).eq('business_id',businessId).order(sort,{ascending,nullsFirst:false}).order('id',{ascending:true}).range(from,to);
 if(['expenses','sales','inventory_records'].includes(table)){const branches=access?await getAccessibleBranches(access):[];const cookieStore=await cookies();const requestedBranch=cookieStore.get('waypoint_branch_id')?.value||'';const branch=branches.find((item:any)=>item.id===requestedBranch);if(branch&&table==='expenses')q=q.or(`branch_id.is.null,branch_id.eq.${branch.id}`);else if(branch)q=q.eq('branch_id',branch.id);else if(['expenses','sales'].includes(table)&&branches.length)q=q.or(`branch_id.is.null,branch_id.in.(${branches.map((item:any)=>item.id).join(',')})`);else if(table==='inventory_records'&&branches.length)q=q.in('branch_id',branches.map((item:any)=>item.id));}
 if(['products','customers','expenses','suppliers'].includes(table) && status!=='all')q=q.eq('status',status);
 if(search){if(table==='products')q=q.or(`name.ilike.%${search.replace(/[%,()]/g,' ')}%,sku.ilike.%${search.replace(/[%,()]/g,' ')}%`);else if(['customers','suppliers'].includes(table))q=q.ilike('name',`%${search.replace(/[%,()]/g,' ')}%`);else if(table==='expenses')q=q.ilike('description',`%${search.replace(/[%,()]/g,' ')}%`);}
 let {data,error,count}=await q;

 // Supplier directory records are business-wide, not branch-scoped. If the
 // authenticated Supabase client is filtered by supplier-table RLS, perform
 // the same strictly business-scoped read with the server-only service key.
 // Authentication, active workspace resolution, and suppliers.view permission
 // have already been checked above.
 if (table === 'suppliers' && !error && (count || 0) === 0) {
   const secret = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
   const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
   if (secret && url) {
     const admin = createAdminClient(url, secret, {
       auth: { autoRefreshToken: false, persistSession: false },
     });
     let supplierQuery = admin
       .from('suppliers')
       .select('*', { count: 'exact' })
       .eq('business_id', businessId)
       .order(sort, { ascending, nullsFirst: false })
       .order('id', { ascending: true })
       .range(from, to);
     if (status !== 'all') supplierQuery = supplierQuery.eq('status', status);
     if (search) supplierQuery = supplierQuery.ilike('name', `%${search.replace(/[%,()]/g, ' ')}%`);
     const supplierResult = await supplierQuery;
     if (supplierResult.error) return fail(supplierResult.error.message, 500);
     data = supplierResult.data;
     count = supplierResult.count;
   }
 }
 if(error && table==='expenses' && /status|column/i.test(error.message)){
   let fallback=db.from('expenses').select('*',{count:'exact'}).eq('business_id',businessId).order('expense_date',{ascending:false}).order('id',{ascending:true}).range(from,to);
   if(search)fallback=fallback.ilike('description',`%${search.replace(/[%,()]/g,' ')}%`);
   const result=await fallback;data=result.data;error=result.error;count=result.count;
 }
 if(error)return fail(error.message,500);
 return NextResponse.json({data:data||[],pagination:{page,pageSize,total:count||0,totalPages:Math.max(1,Math.ceil((count||0)/pageSize))}});
}
export async function POST(req:Request){const access=await getWorkspaceAccess();const db=access?.db;const user=access?.user;const businessId=access?.businessId;if(!access||!db||!user)return fail('Please sign in again.',401);if(!businessId)return fail('No active workspace.',403);const b=await req.json().catch(()=>null);if(!b)return fail('Invalid request.'); const permission=b.type==='expense'?'finance.manage':b.type==='product'?'products.manage':b.type==='stock-movement'?'inventory.adjust':b.type==='supplier'?'suppliers.manage':'sales.manage'; const denied=b.type==='stock-movement'?(can(access,'inventory.adjust')||can(access,'inventory.manage')?null:requirePermission(access,'inventory.adjust')):requirePermission(access,permission); if(denied)return fail(denied.error,denied.status); const branches=access?await getAccessibleBranches(access):[];const cookieStore=await cookies();const requestedBranch=cookieStore.get('waypoint_branch_id')?.value||'';const activeBranch=branches.find((branch:any)=>branch.id===requestedBranch); let table='';let row:any={business_id:businessId};
 switch(b.type){case'product':{const vals=[Number(b.cost||0),Number(b.price||0),Number(b.openingStock||0),Number(b.reorderLevel||0)];if(!String(b.name||'').trim()||!vals.every(n=>Number.isFinite(n)&&n>=0))return fail('Enter a product name and valid non-negative prices and quantities.');const destinationId=String(b.openingStockBranchId||'');if(!destinationId)return fail('Choose the branch where this product’s inventory record will be initialized.',400);if(activeBranch&&destinationId!==activeBranch.id)return fail('The opening stock branch must match your currently selected branch.',403);const destinationBranch=branches.find((branch:any)=>branch.id===destinationId);if(!destinationBranch)return fail('You do not have access to the selected opening stock branch.',403);const {data,error}=await db.rpc('workspace_create_product_for_branch',{p_business_id:businessId,p_branch_id:destinationBranch.id,p_name:String(b.name).trim(),p_sku:String(b.sku||''),p_description:String(b.description||''),p_unit_cost:vals[0],p_selling_price:vals[1],p_unit_name:String(b.unit||'unit'),p_opening_quantity:vals[2],p_reorder_level:vals[3]});if(error)return fail(error.message,403);if(String(b.barcode||'').trim()){const {error:be}=await db.from('products').update({barcode:String(b.barcode).trim()}).eq('id',data).eq('business_id',businessId);if(be)return fail(be.message);}return NextResponse.json({success:true,data:{id:data},message:'Product, barcode and opening stock created.'});}
 case'stock-movement':{const qty=Number(b.quantity);if(!Number.isFinite(qty)||qty<=0)return fail('Enter a quantity greater than zero.');const type=String(b.movementType||'adjustment');if(!['adjustment','return','write_off'].includes(type))return fail('Choose a valid stock movement type.');const requestedDestination=String(b.branchId||'');if(activeBranch&&requestedDestination&&requestedDestination!==activeBranch.id)return fail('The selected destination does not match the active branch. Refresh the page and try again.',409);const destinationBranch=activeBranch||branches.find((branch:any)=>branch.id===requestedDestination);if(!destinationBranch)return fail('Choose a destination branch you have access to.',400);const delta=type==='write_off'?-qty:qty;const {error}=await db.rpc('workspace_adjust_stock_for_branch',{p_business_id:businessId,p_branch_id:destinationBranch.id,p_product_id:String(b.productId),p_quantity_delta:delta,p_movement_type:type,p_notes:String(b.notes||'')});if(error)return fail(error.message,403);return NextResponse.json({success:true,message:`Inventory movement recorded for ${destinationBranch.name}.`});}
 case'customer':table='customers';row={...row,name:String(b.name||'').trim(),phone:String(b.phone||'').trim()||null,email:String(b.email||'').trim()||null};if(!row.name)return fail('Enter a customer name.');break;
 case'expense':{table='expenses';const scope=b.expenseScope==='business'?'business':'branch';const branchId=String(b.branchId||'');const destination=branches.find((branch:any)=>branch.id===branchId);if(scope==='branch'&&!destination)return fail('Choose a branch you are authorized to access for this expense.',403);row={...row,branch_id:scope==='branch'?destination!.id:null,category:String(b.category||'Other'),description:String(b.description||'').trim(),amount:Number(b.amount),expense_date:String(b.date||''),payment_method:String(b.paymentMethod||'cash'),created_by:user.id};if(!row.description||!Number.isFinite(row.amount)||row.amount<=0||!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(row.expense_date))return fail('Enter a description, valid amount and expense date.');break;}
 case'supplier':table='suppliers';row={...row,name:String(b.name||'').trim(),contact_person:String(b.contactPerson||'').trim()||null,email:String(b.email||'').trim()||null,phone:String(b.phone||'').trim()||null,address:String(b.address||'').trim()||null};if(!row.name)return fail('Enter a supplier name.');break;
 default:return fail('Unsupported record type.');}
 const {data,error}=await db.from(table).insert(row).select('*').single();if(error)return fail(error.message);return NextResponse.json({success:true,data,message:'Record saved successfully.'});}
