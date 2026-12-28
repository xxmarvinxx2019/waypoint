import { NextRequest, NextResponse } from 'next/server';
import { getWorkspaceAccess, getAccessibleBranches } from '@/lib/workspace/access';

export async function POST(request: NextRequest) {
  const access = await getWorkspaceAccess();
  if (!access) return NextResponse.json({ error: 'Please sign in again.' }, { status: 401 });
  const body = await request.json().catch(() => ({}));
  const branchId = typeof body.branchId === 'string' && body.branchId.trim() ? body.branchId.trim() : null;
  const branches = await getAccessibleBranches(access);
  if (!branchId && access.roleKey !== 'owner' && branches.length > 1) {
    return NextResponse.json({ error: 'Choose one of your assigned branches. All-branch context is only available to the workspace Owner.' }, { status: 403 });
  }
  if (branchId) {
    if (!branches.some((branch: any) => branch.id === branchId)) {
      return NextResponse.json({ error: 'That branch is not assigned to your workspace access.' }, { status: 403 });
    }
  }
  const response = NextResponse.json({ success: true, branchId });
  response.cookies.set('waypoint_branch_id', branchId || '', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: branchId ? 60 * 60 * 24 * 30 : 0,
  });
  return response;
}
