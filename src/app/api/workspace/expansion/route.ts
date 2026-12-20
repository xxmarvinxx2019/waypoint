import { NextRequest, NextResponse } from 'next/server';
import { createClient as createAdminClient } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/server';

const bundles = {
  branch_only: { label: 'Additional branch', branches: 1, staff: 0, price: 300 },
  staff_only: { label: 'Additional staff', branches: 0, staff: 1, price: 150 },
  branch_starter: { label: 'Branch Starter', branches: 1, staff: 3, price: 599 },
  branch_growth: { label: 'Branch Growth', branches: 1, staff: 5, price: 799 },
  branch_plus: { label: 'Branch Plus', branches: 2, staff: 6, price: 1099 },
} as const;

async function getContext() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { response: NextResponse.json({ error: 'Please sign in again.' }, { status: 401 }) };
  const { data: membership } = await supabase.from('business_memberships').select('business_id,roles(role_key)').eq('user_id', user.id).eq('status', 'active').limit(1).maybeSingle();
  if (!membership) return { response: NextResponse.json({ error: 'Active workspace membership required.' }, { status: 403 }) };
  const role = Array.isArray((membership as any).roles) ? (membership as any).roles[0] : (membership as any).roles;
  if (role?.role_key !== 'owner') return { response: NextResponse.json({ error: 'Only the workspace Owner can manage expansion purchases.' }, { status: 403 }) };
  const secret = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!secret || !url) return { response: NextResponse.json({ error: 'Server configuration is missing SUPABASE_SECRET_KEY.' }, { status: 500 }) };
  return { supabase, user, businessId: membership.business_id, admin: createAdminClient(url, secret, { auth: { autoRefreshToken: false, persistSession: false } }) };
}

export async function GET() {
  const c = await getContext(); if ('response' in c) return c.response;
  const [{ data: entitlement, error: entitlementError }, { data: requests, error: requestError }, { data: paymentMethods, error: methodsError }] = await Promise.all([
    c.supabase.rpc('waypoint_expansion_entitlements', { p_business_id: c.businessId }),
    c.supabase.from('business_expansion_addons').select('id,bundle_code,branch_quantity,staff_quantity,amount_php,status,payment_method,payment_reference,payment_date,created_at,starts_at,expires_at').eq('business_id', c.businessId).order('created_at', { ascending: false }).limit(100),
    c.supabase.from('payment_methods').select('id,name,provider,instructions,account_name,account_number,qr_storage_path').eq('is_active', true).order('name'),
  ]);
  if (entitlementError || requestError || methodsError) return NextResponse.json({ error: entitlementError?.message || requestError?.message || methodsError?.message || 'Unable to load expansion details. Apply the expansion checkout migration first.' }, { status: 500 });
  return NextResponse.json({ businessId: c.businessId, entitlement, requests: requests || [], paymentMethods: paymentMethods || [], bundles });
}

export async function POST(request: NextRequest) {
  const c = await getContext(); if ('response' in c) return c.response;
  const body = await request.json().catch(() => ({}));
  const code = String(body.bundleCode || '') as keyof typeof bundles;
  const bundle = bundles[code];
  if (!bundle) return NextResponse.json({ error: 'Choose a valid expansion bundle.' }, { status: 400 });

  const { data: subscription, error: subscriptionError } = await c.supabase.from('subscriptions').select('status,end_date').eq('business_id', c.businessId).order('created_at', { ascending: false }).limit(1).maybeSingle();
  if (subscriptionError || !subscription || subscription.status !== 'active' || !subscription.end_date || new Date(subscription.end_date).getTime() <= Date.now()) return NextResponse.json({ error: 'An active annual subscription is required before purchasing expansion add-ons.' }, { status: 409 });

  const paymentMethodId = String(body.paymentMethodId || '').trim();
  const paymentReference = String(body.paymentReference || '').trim();
  const paymentDate = String(body.paymentDate || '').trim();
  const receiptStoragePath = String(body.receiptStoragePath || '').trim();
  if (!paymentMethodId) return NextResponse.json({ error: 'Choose a payment method.' }, { status: 400 });
  if (paymentReference.length < 4 || paymentReference.length > 120) return NextResponse.json({ error: 'Enter a valid transaction reference (at least 4 characters).' }, { status: 400 });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(paymentDate) || Number.isNaN(Date.parse(`${paymentDate}T00:00:00`)) || paymentDate > new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())) return NextResponse.json({ error: 'Enter a valid payment date.' }, { status: 400 });
  if (!receiptStoragePath || !receiptStoragePath.startsWith(`${c.user.id}/`)) return NextResponse.json({ error: 'Upload your payment receipt before submitting.' }, { status: 400 });

  const [{ data: method, error: methodError }, { data: receipt, error: receiptError }] = await Promise.all([
    c.admin.from('payment_methods').select('id,name,provider').eq('id', paymentMethodId).eq('is_active', true).maybeSingle(),
    c.admin.storage.from('payment-receipts').download(receiptStoragePath),
  ]);
  if (methodError || !method) return NextResponse.json({ error: 'That payment method is no longer available. Refresh and choose another method.' }, { status: 400 });
  if (receiptError || !receipt) return NextResponse.json({ error: 'We could not verify the uploaded receipt. Please upload it again.' }, { status: 400 });
  if (receipt.size > 5 * 1024 * 1024 || !['image/jpeg', 'image/png', 'application/pdf'].includes(receipt.type || '')) return NextResponse.json({ error: 'Receipt must be a JPG, PNG, or PDF file up to 5 MB.' }, { status: 400 });

  const { data, error } = await c.admin.from('business_expansion_addons').insert({
    business_id: c.businessId,
    bundle_code: code,
    branch_quantity: bundle.branches,
    staff_quantity: bundle.staff,
    amount_php: bundle.price,
    payment_method: method.name,
    payment_method_id: paymentMethodId,
    payment_reference: paymentReference,
    payment_date: paymentDate,
    receipt_storage_path: receiptStoragePath,
    status: 'pending',
    expires_at: subscription.end_date,
  }).select('id,bundle_code,branch_quantity,staff_quantity,amount_php,status,created_at,expires_at').single();
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  // Durable owner notification. The existing workspace notification trigger
  // broadcasts this row to the customer's signed-in notification bell.
  const { error: notificationError } = await c.admin.from('notifications').insert({
    business_id: c.businessId,
    user_id: c.user.id,
    title: 'Add-on payment submitted',
    message: `Your ${bundle.label} payment of ₱${bundle.price.toLocaleString('en-PH')} was received and is awaiting verification. Your capacity will be added after approval.`,
    notification_type: 'expansion_addon',
    severity: 'info',
    source_key: `expansion-addon:${data.id}:submitted`,
    href: '/dashboard/expansion',
  });
  if (notificationError) console.error('Unable to create expansion submission notification:', notificationError.message);

  return NextResponse.json({ success: true, request: data, message: 'Payment submitted for verification. You can track its status below. Additional staff and branch capacity will be activated after approval.' });
}
