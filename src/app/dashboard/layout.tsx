import { redirect } from "next/navigation";
import { getWorkspaceAccess, getAccessibleBranches } from "@/lib/workspace/access";
import { WorkspaceShell } from "@/components/workspace/shell";
import Link from 'next/link';
import { cookies } from 'next/headers';
export default async function DashboardLayout({children}:{children:React.ReactNode}) {
 const access = await getWorkspaceAccess();
 if (!access) redirect('/login');
 const user = access.user;
 if (user.app_metadata?.must_change_password === true) redirect('/first-login');

 // These reads are independent once workspace access has been resolved.
 const [subscriptionResult, accessibleBranches] = await Promise.all([
  access.db.from('subscriptions').select('status,start_date,end_date').eq('business_id',access.businessId).order('created_at',{ascending:false}).limit(1).maybeSingle(),
  getAccessibleBranches(access),
 ]);
 const business = access.business;
 if (!business) redirect('/onboarding');

 const subscription = subscriptionResult.data;
 const expiry = subscription?.end_date ? new Date(subscription.end_date) : null;
 const now = new Date();
 const daysLeft = expiry ? Math.ceil((expiry.getTime()-now.getTime())/86400000) : null;
 if (subscription && (subscription.status !== 'active' || (expiry && expiry.getTime() < now.getTime()))) redirect('/subscription-expired');

 const cookieStore = await cookies();
 const requestedBranch = cookieStore.get('waypoint_branch_id')?.value || '';
 const activeBranchId = accessibleBranches.some((branch:any)=>branch.id===requestedBranch)
  ? requestedBranch
  : (access.roleKey !== 'owner' && accessibleBranches.length === 1 ? accessibleBranches[0].id : '');
 const firstName = (user.user_metadata?.full_name as string|undefined)?.trim().split(/\s+/)[0] || user.email?.split('@')[0] || 'there';

 return <WorkspaceShell businessName={business.name} businessId={access.businessId} userId={user.id} industry={business.industry} firstName={firstName} roleKey={access.roleKey} permissions={[...access.permissions].filter((permission)=>permission!=='*')} branches={accessibleBranches} activeBranchId={activeBranchId}>
  {daysLeft !== null && daysLeft <= 30 ? <div className="mx-auto mt-4 max-w-[1500px] px-5 sm:px-8 lg:px-10"><div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900"><span><strong>Subscription renewal reminder:</strong> Your Waypoint access {daysLeft<=0?'has expired':`expires in ${daysLeft} day${daysLeft===1?'':'s'}`} ({expiry?.toLocaleDateString('en-PH')}). Renew early to avoid interruption.</span><Link href="/subscription-renewal" className="rounded-lg bg-amber-900 px-3 py-2 font-bold text-white">Renew subscription</Link></div></div> : null}
  {children}
 </WorkspaceShell>;
}
