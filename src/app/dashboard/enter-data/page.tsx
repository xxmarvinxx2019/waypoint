import { redirect } from 'next/navigation';
import { cookies } from 'next/headers';
import { ManualEntry } from '@/components/workspace/manual-entry';
import { getWorkspaceAccess, getAccessibleBranches } from '@/lib/workspace/access';

export default async function EnterDataPage() {
  const access = await getWorkspaceAccess();
  if (!access) redirect('/login');
  const supabase = access.db;
  const [productsRes, customersRes, branches] = await Promise.all([
    supabase.from('products').select('id,name,sku,selling_price,unit_cost').eq('business_id', access.businessId).eq('status','active').order('name').limit(500),
    supabase.from('customers').select('id,name').eq('business_id', access.businessId).order('name').limit(500),
    getAccessibleBranches(access),
  ]);
  const cookieStore = await cookies();
  const selectedId = cookieStore.get('waypoint_branch_id')?.value || '';
  const defaultBranchId = branches.some((b:any)=>b.id===selectedId) ? selectedId : (branches[0]?.id || '');
  return <ManualEntry products={productsRes.data || []} customers={customersRes.data || []} branches={branches} defaultBranchId={defaultBranchId}/>;
}
