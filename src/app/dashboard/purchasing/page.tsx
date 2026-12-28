import { PurchasingWorkspace } from '@/components/workspace/purchasing-workspace';
import { can, getWorkspaceAccess } from '@/lib/workspace/access';
import { redirect } from 'next/navigation';
import { cookies } from 'next/headers';
import { getAccessibleBranches } from '@/lib/workspace/access';
import { createClient as createAdminClient } from '@supabase/supabase-js';

export default async function PurchasingPage() {
  const access = await getWorkspaceAccess();

  if (!access) {
    redirect('/login');
  }

  const canViewPurchasing =
    access.roleKey?.toLowerCase() === 'owner' ||
    ['purchasing.view', 'purchasing.manage', 'purchasing.receive', 'purchasing.approve'].some(
      (permission) => can(access, permission),
    );

  if (!canViewPurchasing) {
    redirect('/dashboard/no-access');
  }

  const db = access.db;
  const branches = await getAccessibleBranches(access);
  const cookieStore = await cookies();
  const requestedBranchId = cookieStore.get('waypoint_branch_id')?.value || '';
  const selectedBranchId = branches.some((branch: any) => branch.id === requestedBranchId) ? requestedBranchId : '';
  const {
    data: { user },
  } = await db.auth.getUser();

  if (!user) {
    redirect('/login');
  }



  const [productsResult, suppliersResult] = await Promise.all([
    db.from('products').select('id, name, unit_cost')
      .eq('business_id', access.businessId).eq('status', 'active')
      .order('name').limit(500),
    db.from('suppliers').select('id, name')
      .eq('business_id', access.businessId).eq('status', 'active')
      .order('name').limit(500),
  ]);

  let products = productsResult.data || [];
  let suppliers = suppliersResult.data || [];

  // Match the supplier-directory fallback: keep reads restricted to the active
  // business and only use the server-only key after workspace authorization.
  if (!products.length || !suppliers.length) {
    const secret = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    if (secret && url) {
      const admin = createAdminClient(url, secret, {
        auth: { autoRefreshToken: false, persistSession: false },
      });

      if (!products.length) {
        const result = await admin.from('products').select('id, name, unit_cost')
          .eq('business_id', access.businessId).eq('status', 'active')
          .order('name').limit(500);
        if (!result.error) products = result.data || [];
      }

      if (!suppliers.length) {
        const result = await admin.from('suppliers').select('id, name')
          .eq('business_id', access.businessId).eq('status', 'active')
          .order('name').limit(500);
        if (!result.error) suppliers = result.data || [];
      }
    }
  }

  return (
    <PurchasingWorkspace
      products={products}
      suppliers={suppliers}
      branches={branches.map((branch: any) => ({ id: branch.id, name: branch.name || branch.code || 'Branch' }))}
      selectedBranchId={selectedBranchId}
      canManage={access.roleKey?.toLowerCase() === 'owner' || can(access, 'purchasing.manage')}
      canReceive={
        access.roleKey?.toLowerCase() === 'owner' || can(access, 'purchasing.receive') || can(access, 'purchasing.manage')
      }
    />
  );
}
