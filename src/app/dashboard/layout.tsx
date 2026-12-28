import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { WorkspaceShell } from "@/components/workspace/shell";
import Link from 'next/link';
import { cookies } from 'next/headers';
export default async function DashboardLayout({children}:{children:React.ReactNode}) {
 const supabase=await createClient(); const {data:{user}}=await supabase.auth.getUser(); if(!user) redirect('/login'); if(user.app_metadata?.must_change_password===true) redirect('/first-login');
 const {data:memberships}=await supabase.from('business_memberships').select('id,business_id,role_id,businesses(id,name,industry,currency_code),roles(role_key)').eq('user_id',user.id).eq('status','active');
 const business=(memberships??[]).map((m:any)=>Array.isArray(m.businesses)?m.businesses[0]:m.businesses).find(Boolean); if(!business) redirect('/onboarding');
 const activeMembership=(memberships??[]).find((m:any)=>{const b=Array.isArray(m.businesses)?m.businesses[0]:m.businesses;return !!b;});
 const businessId=business.id;
 const {data:subscription}=await supabase.from('subscriptions').select('status,start_date,end_date').eq('business_id',businessId).order('created_at',{ascending:false}).limit(1).maybeSingle();
 const expiry=subscription?.end_date?new Date(subscription.end_date):null; const now=new Date(); const daysLeft=expiry?Math.ceil((expiry.getTime()-now.getTime())/86400000):null;
 if(subscription && (subscription.status!=='active' || (expiry && expiry.getTime()<now.getTime()))) redirect('/subscription-expired');
 const role=activeMembership?(Array.isArray((activeMembership as any).roles)?(activeMembership as any).roles[0]:(activeMembership as any).roles):null;
 const {data:grants}=activeMembership?await supabase.from('role_permissions').select('permissions(permission_key)').eq('role_id',(activeMembership as any).role_id):{data:[] as any[]};
 const permissions=(grants||[]).map((g:any)=>{const p=Array.isArray(g.permissions)?g.permissions[0]:g.permissions;return p?.permission_key;}).filter(Boolean);
 const roleKey=role?.role_key||'staff';
 const {data:activeBranches}=await supabase.from('branches').select('id,name,code').eq('business_id',businessId).eq('status','active').order('created_at',{ascending:true});
 let accessibleBranches=activeBranches||[];
 if(roleKey!=='owner'&&activeMembership){
  const {data:assignments}=await supabase.from('business_membership_branches').select('branch_id').eq('business_id',businessId).eq('membership_id',(activeMembership as any).id);
  const assignedIds=new Set((assignments||[]).map((row:any)=>row.branch_id));
  accessibleBranches=accessibleBranches.filter((branch:any)=>assignedIds.has(branch.id));
 }
 const cookieStore=await cookies();
 const requestedBranch=cookieStore.get('waypoint_branch_id')?.value||'';
 const activeBranchId=accessibleBranches.some((branch:any)=>branch.id===requestedBranch)?requestedBranch:(roleKey!=='owner' && accessibleBranches.length===1 ? accessibleBranches[0].id : '');
 const firstName=(user.user_metadata?.full_name as string|undefined)?.trim().split(/\s+/)[0]||user.email?.split('@')[0]||'there';
 return <WorkspaceShell businessName={business.name} businessId={businessId} userId={user.id} industry={business.industry} firstName={firstName} roleKey={roleKey} permissions={permissions} branches={accessibleBranches} activeBranchId={activeBranchId}>{daysLeft!==null && daysLeft<=30 ? <div className="mx-auto mt-4 max-w-[1500px] px-5 sm:px-8 lg:px-10"><div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900"><span><strong>Subscription renewal reminder:</strong> Your Waypoint access {daysLeft<=0?'has expired':`expires in ${daysLeft} day${daysLeft===1?'':'s'}`} ({expiry?.toLocaleDateString('en-PH')}). Renew early to avoid interruption.</span><Link href="/subscription-renewal" className="rounded-lg bg-amber-900 px-3 py-2 font-bold text-white">Renew subscription</Link></div></div>:null}{children}</WorkspaceShell>;
}
