import { cache } from 'react';
import { createClient } from '@/lib/supabase/server';

export type WorkspaceAccess = {
  db: Awaited<ReturnType<typeof createClient>>;
  user: any;
  businessId: string;
  business: { id: string; name: string; industry: string | null; currency_code: string | null };
  membershipId: string;
  roleKey: string;
  permissions: Set<string>;
};

export const getWorkspaceAccess = cache(async (): Promise<WorkspaceAccess | null> => {
  const db = await createClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user) return null;
  // Match the dashboard layout's workspace resolution: select the first active
  // membership that still resolves to a business. Avoid an independent
  // limit(1) query choosing a different membership/business context.
  const { data: memberships, error: membershipError } = await db
    .from('business_memberships')
    .select('id,business_id,role_id,roles(role_key),businesses(id,name,industry,currency_code)')
    .eq('user_id', user.id)
    .eq('status', 'active');
  if (membershipError) return null;
  const membership = (memberships || []).find((item: any) => {
    const business = Array.isArray(item.businesses) ? item.businesses[0] : item.businesses;
    return Boolean(business?.id);
  }) as any;
  if (!membership) return null;
  const role = Array.isArray((membership as any).roles) ? (membership as any).roles[0] : (membership as any).roles;
  if (!role?.role_key) return null;
  const { data: grants } = await db
    .from('role_permissions')
    .select('permissions(permission_key)')
    .eq('role_id', membership.role_id);
  const permissions = new Set((grants || []).map((g: any) => {
    const p = Array.isArray(g.permissions) ? g.permissions[0] : g.permissions;
    return p?.permission_key;
  }).filter(Boolean));
  // Owner is always unrestricted, including permissions added by future migrations.
  if (role.role_key === 'owner') permissions.add('*');
  const business = Array.isArray(membership.businesses) ? membership.businesses[0] : membership.businesses;
  return { db, user, businessId: membership.business_id, business, membershipId: membership.id, roleKey: role.role_key, permissions };
});

const permissionImplications: Record<string, string[]> = {
  'sales.view': ['sales.manage', 'sales.create'],
  'inventory.view': ['inventory.manage', 'inventory.adjust'],
  'products.view': ['products.manage'],
  'finance.view': ['finance.manage', 'expenses.view', 'expenses.manage'],
  'customers.view': ['customers.manage', 'sales.manage'],
  'suppliers.view': ['suppliers.manage'],
  'purchasing.view': ['purchasing.manage', 'purchasing.receive', 'purchasing.approve'],
  'integrations.view': ['integrations.manage', 'imports.manage'],
  'team.view': ['team.manage', 'workspace.manage'],
};

export function can(access: WorkspaceAccess, permission: string) {
  if (access.roleKey?.toLowerCase() === 'owner' || access.permissions.has('*') || access.permissions.has(permission)) return true;
  return (permissionImplications[permission] || []).some(grant => access.permissions.has(grant));
}

export function requirePermission(access: WorkspaceAccess | null, permission: string) {
  if (!access) return { error: 'An active workspace membership is required.', status: 403 as const };
  if (!can(access, permission)) return { error: 'You do not have permission to perform this action.', status: 403 as const };
  return null;
}


/** Returns only active branches the current membership is allowed to operate in. */
export const getAccessibleBranches = cache(async (access: WorkspaceAccess) => {
  const { data: branches, error } = await access.db
    .from('branches')
    .select('id,name,code,status,created_at')
    .eq('business_id', access.businessId)
    .eq('status', 'active')
    .order('created_at', { ascending: true });
  if (error) throw new Error(`Unable to load accessible branches: ${error.message}`);
  if (access.roleKey === 'owner') return branches || [];
  const { data: assignments, error: assignmentError } = await access.db
    .from('business_membership_branches')
    .select('branch_id')
    .eq('business_id', access.businessId)
    .eq('membership_id', access.membershipId);
  if (assignmentError) throw new Error(`Unable to verify branch assignments: ${assignmentError.message}`);
  const allowed = new Set((assignments || []).map((row: any) => row.branch_id));
  return (branches || []).filter((branch: any) => allowed.has(branch.id));
});
