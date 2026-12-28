import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { createClient } from '@/lib/supabase/server';
import { getWorkspaceAccess, getAccessibleBranches, requirePermission } from '@/lib/workspace/access';
const fail=(error:string,status=400)=>NextResponse.json({error},{status});
export async function POST(req:Request){
 const access=await getWorkspaceAccess(); const denied=requirePermission(access,'sales.manage'); if(denied)return fail(denied.error,denied.status);
 const supabase=await createClient(); const {data:{user}}=await supabase.auth.getUser(); if(!user)return fail('Please sign in again.',401);
 const body=await req.json().catch(()=>null); if(!body)return fail('Invalid checkout request.');
 const membership={business_id:access!.businessId};
 const accessibleBranches=await getAccessibleBranches(access!);
 const cookieStore=await cookies();
 const requestedBranchId=String(body.branchId||cookieStore.get('waypoint_branch_id')?.value||'');
 const branch=accessibleBranches.find((item:any)=>item.id===requestedBranchId) || (accessibleBranches.length===1 ? accessibleBranches[0] : null);
 if(!branch)return fail('Select a specific destination branch before completing a sale. All Accessible Branches is a viewing context, not a checkout destination.',400);
 const items=Array.isArray(body.items)?body.items:[]; if(!items.length)return fail('Add products to the sale.');
 const clean=items.map((x:any)=>({product_id:String(x.productId||''),quantity:Number(x.quantity),unit_price:x.unitPrice===undefined?null:Number(x.unitPrice)}));
 if(clean.some((x:any)=>!x.product_id||!Number.isFinite(x.quantity)||x.quantity<=0||(x.unit_price!==null&&(!Number.isFinite(x.unit_price)||x.unit_price<0))))return fail('Check the product quantities and prices.');
 const {data,error}=await supabase.rpc('workspace_checkout',{p_business_id:membership.business_id,p_branch_id:branch.id,p_customer_id:body.customerId||null,p_payment_method:String(body.paymentMethod||'cash'),p_discount:Number(body.discount||0),p_items:clean,p_reference:String(body.reference||'').trim()||null});
 if(error)return fail(error.message,400);
 // Create a durable notification for the user who completed the checkout.
 // The database trigger added by the workspace Realtime migration broadcasts
 // this row to that user's private notification channel.
 const saleId=String(data);
 const {error:notificationError}=await supabase.from('notifications').insert({
  business_id:membership.business_id,
  user_id:user.id,
  title:'Sale completed successfully',
  message:`A sale was completed successfully. Reference: ${saleId}.`,
  notification_type:'sales',
  severity:'success',
  source_key:`sale:${saleId}`,
  href:'/dashboard/sales',
 });
 // Do not report a successful checkout as failed if notification creation fails.
 if(notificationError)console.error('Unable to create sale notification:',notificationError.message);
 return NextResponse.json({success:true,saleId:data,message:'Sale completed and inventory updated.'});
}
