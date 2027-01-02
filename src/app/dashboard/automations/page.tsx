import { redirect } from 'next/navigation';
import { getWorkspaceAccess, getAccessibleBranches, can } from '@/lib/workspace/access';
import { AutomationCenter } from '@/components/workspace/automation-center';

export default async function AutomationsPage(){
 const access=await getWorkspaceAccess();
 if(!access)redirect('/login');
 if(access.roleKey!=='owner'&&!can(access,'automations.view')&&!can(access,'automations.manage'))redirect('/dashboard/no-access');
 const [branches,business]=await Promise.all([
  getAccessibleBranches(access),
  access.db.from('businesses').select('currency_code').eq('id',access.businessId).maybeSingle()
 ]);
 return <AutomationCenter branches={branches.map((b:any)=>({id:b.id,name:b.name}))} currency={business.data?.currency_code||'PHP'}/>;
}
