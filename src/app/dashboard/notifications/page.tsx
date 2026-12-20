import { getWorkspaceAccess, can } from '@/lib/workspace/access';
import { redirect } from 'next/navigation';
import { NotificationsCenter } from '@/components/workspace/notifications-center';
export default async function NotificationsPage(){
 const access=await getWorkspaceAccess();if(!access)redirect('/login');
 if(access.roleKey!=='owner'&&!can(access,'notifications.view')&&!can(access,'notifications.manage'))redirect('/dashboard/no-access');
 return <main className="mx-auto max-w-[1200px] px-5 pb-24 pt-8 sm:px-8"><div><p className="text-xs font-semibold uppercase tracking-[.12em] text-[#16804d]">Workspace activity</p><h1 className="mt-2 text-3xl font-extrabold tracking-tight text-[#17251e]">Notifications</h1><p className="mt-2 text-sm text-[#718078]">Important changes and actions that may need your attention.</p></div><NotificationsCenter/></main>;
}
