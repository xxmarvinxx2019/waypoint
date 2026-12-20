import { NextRequest, NextResponse } from 'next/server';
import { createClient as createAdminClient } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/server';

async function adminContext() {
  const session = await createClient();
  const { data: { user } } = await session.auth.getUser();
  if (!user) return { response: NextResponse.json({ error: 'Please sign in.' }, { status: 401 }) };
  const { data: allowed, error } = await session.rpc('is_platform_admin');
  if (error || !allowed) return { response: NextResponse.json({ error: 'Platform administrator access required.' }, { status: 403 }) };
  const secret = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!secret || !url) return { response: NextResponse.json({ error: 'Server configuration is missing SUPABASE_SECRET_KEY.' }, { status: 500 }) };
  return { user, admin: createAdminClient(url, secret, { auth: { autoRefreshToken: false, persistSession: false } }) };
}

export async function GET() {
  const c = await adminContext(); if ('response' in c) return c.response;
  const { data, error } = await c.admin.from('business_expansion_addons').select('*,businesses(name)').order('created_at', { ascending: false }).limit(200);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const requests = await Promise.all((data || []).map(async row => {
    let receiptUrl: string | null = null;
    if (row.receipt_storage_path) {
      const { data: signed } = await c.admin.storage.from('payment-receipts').createSignedUrl(row.receipt_storage_path, 15 * 60);
      receiptUrl = signed?.signedUrl || null;
    }
    return { ...row, receipt_url: receiptUrl };
  }));
  return NextResponse.json({ requests });
}

export async function PATCH(req: NextRequest) {
  const c = await adminContext(); if ('response' in c) return c.response;
  const body = await req.json().catch(() => ({})); const id = String(body.id || ''); const decision = String(body.decision || '');
  if (!id || !['approve', 'reject'].includes(decision)) return NextResponse.json({ error: 'Invalid review action.' }, { status: 400 });
  const { data: row, error: loadError } = await c.admin.from('business_expansion_addons').select('id,business_id,bundle_code,branch_quantity,staff_quantity,amount_php,status').eq('id', id).single();
  if (loadError || !row) return NextResponse.json({ error: 'Expansion request not found.' }, { status: 404 });
  if (row.status !== 'pending') return NextResponse.json({ error: 'This request has already been reviewed.' }, { status: 409 });
  let update: Record<string, any> = { status: decision === 'approve' ? 'active' : 'rejected', updated_at: new Date().toISOString(), notes: String(body.notes || '').trim() || null };
  if (decision === 'approve') {
    const { data: sub, error } = await c.admin.from('subscriptions').select('status,end_date').eq('business_id', row.business_id).order('created_at', { ascending: false }).limit(1).maybeSingle();
    if (error || !sub || sub.status !== 'active' || !sub.end_date || new Date(sub.end_date).getTime() <= Date.now()) return NextResponse.json({ error: 'The business does not have an active subscription. Renew it before approving this add-on.' }, { status: 409 });
    update = { ...update, starts_at: new Date().toISOString(), expires_at: sub.end_date };
  }
  const { error } = await c.admin.from('business_expansion_addons').update(update).eq('id', id).eq('status', 'pending');
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  await c.admin.from('audit_logs').insert({ actor_user_id: c.user.id, business_id: row.business_id, action: decision === 'approve' ? 'expansion_addon.approved' : 'expansion_addon.rejected', entity_type: 'business_expansion_addon', entity_id: id, metadata: { decision, notes: update.notes } });

  // Notify the workspace Owner about the final payment decision.
  const { data: memberships, error: membershipError } = await c.admin
    .from('business_memberships')
    .select('user_id,roles(role_key)')
    .eq('business_id', row.business_id)
    .eq('status', 'active');
  if (!membershipError) {
    const owner = (memberships || []).find((membership: any) => {
      const role = Array.isArray(membership.roles) ? membership.roles[0] : membership.roles;
      return role?.role_key === 'owner';
    });
    if (owner?.user_id) {
      const approved = decision === 'approve';
      const message = approved
        ? `Your add-on purchase has been approved. ${row.branch_quantity} branch(es) and ${row.staff_quantity} staff seat(s) have been added to your workspace until your subscription expires.`
        : `Your add-on payment was not approved. Please review the administrator's note and contact Waypoint support if you need assistance.${update.notes ? ` Note: ${update.notes}` : ''}`;
      const { error: notificationError } = await c.admin.from('notifications').insert({
        business_id: row.business_id,
        user_id: owner.user_id,
        title: approved ? 'Your add-ons are now active' : 'Add-on payment needs attention',
        message,
        notification_type: 'expansion_addon',
        severity: approved ? 'success' : 'warning',
        source_key: `expansion-addon:${id}:${decision}`,
        href: '/dashboard/expansion',
      });
      if (notificationError) console.error('Unable to create expansion decision notification:', notificationError.message);
    }
  } else {
    console.error('Unable to find expansion purchase owner for notification:', membershipError.message);
  }

  return NextResponse.json({ success: true });
}
