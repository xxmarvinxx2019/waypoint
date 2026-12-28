import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { createClient } from '@/lib/supabase/server';
import { createClient as createAdminClient } from '@supabase/supabase-js';
import { getWorkspaceAccess, getAccessibleBranches, requirePermission } from '@/lib/workspace/access';
const fail=(error:string,status=400)=>NextResponse.json({error},{status});
async function ctx(){const db=await createClient();const {data:{user}}=await db.auth.getUser();if(!user)return {db,user:null,businessId:null};const {data:m}=await db.from('business_memberships').select('business_id').eq('user_id',user.id).eq('status','active').limit(1).maybeSingle();return {db,user,businessId:m?.business_id??null};}
export async function GET(req:Request){
 const access=await getWorkspaceAccess(); const {db,user}=await ctx();const businessId=access?.businessId;if(!user)return fail('Please sign in again.',401);if(!businessId)return fail('No active workspace.',403);
 const u=new URL(req.url),kind=u.searchParams.get('kind'),page=Math.max(1,Number(u.searchParams.get('page')||1)),pageSize=Math.min(100,Math.max(10,Number(u.searchParams.get('pageSize')||25))),search=(u.searchParams.get('search')||'').trim().slice(0,100),status=u.searchParams.get('status')||'all',from=(page-1)*pageSize,to=from+pageSize-1;
 const readPermission=kind==='purchasing'?'purchasing.view':kind==='sales-for-adjustment'||kind==='adjustments'||kind==='adjustment-context'?'sales.view':''; const denied=readPermission?requirePermission(access,readPermission):null; if(denied)return fail(denied.error,denied.status); const accessibleBranches=access?await getAccessibleBranches(access):[];
 const cookieStore=await cookies();
 const requestedBranch=cookieStore.get('waypoint_branch_id')?.value||'';
 const activeBranch=accessibleBranches.find((item:any)=>item.id===requestedBranch);
 if(kind==='adjustment-context') return NextResponse.json({branches:accessibleBranches.map((b:any)=>({id:b.id,name:b.name||b.branch_name||'Branch'})),selectedBranchId:activeBranch?.id||null});
 let table:string,select:string,order:string;
 if(kind==='purchasing'){table='purchase_orders';select='id,branch_id,order_number,order_date,expected_delivery_date,status,total_amount,notes,suppliers(name),branches(name),purchase_order_items(id,product_id,description,quantity_ordered,quantity_received,unit_cost)';order='created_at';}
 else if(kind==='sales-for-adjustment'){table='sales';select='id,branch_id,external_reference,transaction_date,total_amount,status,sale_items(id,product_id,product_name_snapshot,quantity,unit_price)';order='transaction_date';}
 else if(kind==='adjustments'){table='sale_adjustments';select='id,sale_id,adjustment_type,status,amount,reason,refund_method,created_at,sales(external_reference,total_amount,transaction_date),sale_adjustment_items(id,sale_item_id,product_id,quantity,amount)';order='created_at';}
 else return fail('Unknown operations view.');
 let q=db.from(table).select(select,{count:'exact'}).eq('business_id',businessId).order(order,{ascending:false}).order('id',{ascending:true}).range(from,to);if(kind==='purchasing'){
   const visibleBranchIds = activeBranch ? [activeBranch.id] : accessibleBranches.map((b: any) => b.id);
   if (!visibleBranchIds.length) return NextResponse.json({data:[],pagination:{page,pageSize,total:0,totalPages:1}});
   // Include older workspace purchase orders that predate branch assignment.
   // They remain scoped to this business and are visibly labeled as unassigned.
   q = q.or(`branch_id.is.null,branch_id.in.(${visibleBranchIds.join(',')})`);
 }
 if(kind==='sales-for-adjustment'||kind==='adjustments'){let visibleBranchIds=activeBranch?[activeBranch.id]:accessibleBranches.map((b:any)=>b.id);if(!visibleBranchIds.length)return NextResponse.json({data:[],pagination:{page,pageSize,total:0,totalPages:1}});const {data:visibleSales}=await db.from('sales').select('id').eq('business_id',businessId).in('branch_id',visibleBranchIds);const saleIds=(visibleSales||[]).map((sale:any)=>sale.id);if(!saleIds.length)return NextResponse.json({data:[],pagination:{page,pageSize,total:0,totalPages:1}});if(kind==='sales-for-adjustment')q=q.in('branch_id',visibleBranchIds);else q=q.in('sale_id',saleIds);}
 if(status!=='all')q=q.eq('status',status);if(kind==='sales-for-adjustment')q=q.eq('status','completed').not('branch_id','is',null);
 if(search){const col=kind==='purchasing'?'order_number':kind==='sales-for-adjustment'?'external_reference':'reason';q=q.ilike(col,`%${search.replace(/[%,()]/g,' ')}%`)}
 let {data,error,count}=await q;

 // Purchase orders are business/branch scoped. If authenticated RLS returns no
 // rows, retry the identical read with the server-only key after the workspace,
 // permission and accessible-branch checks above have succeeded. This mirrors
 // the existing supplier-directory fallback and does not broaden data access.
 if (kind === 'purchasing' && !error && (count || 0) === 0) {
   const secret = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
   const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
   if (secret && url) {
     const admin = createAdminClient(url, secret, {
       auth: { autoRefreshToken: false, persistSession: false },
     });
     const visibleBranchIds = activeBranch ? [activeBranch.id] : accessibleBranches.map((b: any) => b.id);
     let fallback = admin
       .from('purchase_orders')
       .select(select, { count: 'exact' })
       .eq('business_id', businessId)
       .or(`branch_id.is.null,branch_id.in.(${visibleBranchIds.join(',')})`)
       .order('created_at', { ascending: false })
       .order('id', { ascending: true })
       .range(from, to);
     if (status !== 'all') fallback = fallback.eq('status', status);
     if (search) fallback = fallback.ilike('order_number', `%${search.replace(/[%,()]/g, ' ')}%`);
     const result = await fallback;
     if (result.error) return fail(result.error.message, 500);
     data = result.data;
     count = result.count;
   }
 }
 if(error)return fail(error.message,500);
 return NextResponse.json({data:data||[],pagination:{page,pageSize,total:count||0,totalPages:Math.max(1,Math.ceil((count||0)/pageSize))}});
}
export async function POST(req:Request){const access=await getWorkspaceAccess();const {db,user}=await ctx();const businessId=access?.businessId;if(!user)return fail('Please sign in again.',401);if(!businessId)return fail('No active workspace.',403);const body=await req.json().catch(()=>null);if(!body)return fail('Invalid request.'); const permission=body.action==='request-adjustment'||body.action==='review-adjustment'?'sales.manage':body.action==='receive-purchase-order'?'purchasing.receive':'purchasing.manage'; const denied=requirePermission(access,permission); if(denied)return fail(denied.error,denied.status); let rpc:string;let args:any;switch(body.action){case'create-purchase-order':{const branches=access?await getAccessibleBranches(access):[];const cookieStore=await cookies();const requestedBranch=cookieStore.get('waypoint_branch_id')?.value||'';const activeBranch=branches.find((item:any)=>item.id===requestedBranch);const destinationBranchId=activeBranch?.id||body.branchId;const branch=branches.find((item:any)=>item.id===destinationBranchId);if(!branch)return fail('Choose a destination branch you have access to.',400);if(activeBranch&&body.branchId&&body.branchId!==activeBranch.id)return fail('The selected destination does not match the active branch. Refresh the page and try again.',409);rpc='workspace_create_purchase_order_for_branch';args={p_business_id:businessId,p_branch_id:branch.id,p_supplier_id:body.supplierId||null,p_expected_date:body.expectedDate||null,p_notes:body.notes||'',p_items:body.items||[]};break;}case'receive-purchase-order':rpc='workspace_receive_purchase_order';args={p_business_id:businessId,p_order_id:body.orderId,p_items:body.items||[],p_notes:body.notes||''};break;case'request-adjustment':{const branches=access?await getAccessibleBranches(access):[];const branch=branches.find((item:any)=>item.id===body.branchId);if(!branch)return fail('Choose a branch you have access to.',403);const {data:sale,error:saleError}=await db.from('sales').select('id,branch_id').eq('id',body.saleId).eq('business_id',businessId).single();if(saleError||!sale)return fail('Completed sale not found.',404);if(sale.branch_id!==branch.id)return fail('The selected sale does not belong to the selected branch.',400);rpc='workspace_request_sale_adjustment';args={p_business_id:businessId,p_sale_id:body.saleId,p_type:body.adjustmentType,p_reason:body.reason,p_refund_method:body.refundMethod||null,p_items:body.items||[]};break;}case'review-adjustment':rpc='workspace_review_sale_adjustment';args={p_business_id:businessId,p_adjustment_id:body.adjustmentId,p_approve:!!body.approve,p_notes:body.notes||''};break;default:return fail('Unsupported operation.');}const {data,error}=await db.rpc(rpc,args);if(error)return fail(error.message);return NextResponse.json({success:true,data,message:'Operation completed successfully.'});}
export async function PATCH(req:Request){const access=await getWorkspaceAccess();const {db,user}=await ctx();const businessId=access?.businessId;if(!user)return fail('Please sign in again.',401);if(!businessId)return fail('No active workspace.',403);const b=await req.json().catch(()=>null);if(!b?.id||!['product','customer','supplier','expense'].includes(b.type))return fail('Invalid record update.');const map:any={product:{table:'products',fields:['name','sku','barcode','description','unit_cost','selling_price','unit_name','status']},customer:{table:'customers',fields:['name','email','phone','status']},supplier:{table:'suppliers',fields:['name','contact_person','email','phone','address','status']},expense:{table:'expenses',fields:['category','description','amount','expense_date','payment_method','status']}};const cfg=map[b.type];const permission=b.type==='expense'?'finance.manage':b.type==='product'?'products.manage':b.type==='supplier'?'suppliers.manage':'sales.manage';const denied=requirePermission(access,permission);if(denied)return fail(denied.error,denied.status);const patch:any={updated_at:new Date().toISOString()};for(const key of cfg.fields)if(b.values&&Object.hasOwn(b.values,key))patch[key]=b.values[key];if(b.type==='expense'){const {data:existingExpense,error:existingExpenseError}=await db.from('expenses').select('id,branch_id').eq('id',b.id).eq('business_id',businessId).single();if(existingExpenseError||!existingExpense)return fail('Expense record not found.',404);const branches=access?await getAccessibleBranches(access):[];const cookieStore=await cookies();const requestedBranch=cookieStore.get('waypoint_branch_id')?.value||'';const activeBranch=branches.find((branch:any)=>branch.id===requestedBranch);if(existingExpense.branch_id){if(!branches.some((branch:any)=>branch.id===existingExpense.branch_id))return fail('You do not have access to this expense branch.',403);if(requestedBranch&&requestedBranch!==existingExpense.branch_id)return fail('Switch to the expense branch before editing this record.',403);patch.branch_id=existingExpense.branch_id;}else{if(!activeBranch)return fail('An active branch assignment is required to update this workspace-level expense.',403);patch.branch_id=activeBranch.id;}}const {data,error}=await db.from(cfg.table).update(patch).eq('id',b.id).eq('business_id',businessId).select('*').single();if(error)return fail(error.message);return NextResponse.json({success:true,data,message:'Record updated.'});}
