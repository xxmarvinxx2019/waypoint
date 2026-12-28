
import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getWorkspaceAccess, requirePermission } from '@/lib/workspace/access';

const fail = (error: string, status = 400) =>
  NextResponse.json({ error }, { status });

async function getContext() {
  const db = await createClient();

  const {
    data: { user },
  } = await db.auth.getUser();

  if (!user) {
    return { db, user: null, businessId: null };
  }

  const { data: membership } = await db
    .from('business_memberships')
    .select('business_id')
    .eq('user_id', user.id)
    .eq('status', 'active')
    .limit(1)
    .maybeSingle();

  return {
    db,
    user,
    businessId: membership?.business_id ?? null,
  };
}

export async function POST(req: Request) {
  const access = await getWorkspaceAccess();
  const { db, user, businessId } = await getContext();

  if (!user) {
    return fail('Please sign in again.', 401);
  }

  if (!businessId) {
    return fail('No active workspace.', 403);
  }

  const form = await req.formData();

  const file = form.get('file');
  const expenseId = String(form.get('expenseId') || '');
  const purchaseOrderId = String(form.get('purchaseOrderId') || '');

  const requiredPermission = expenseId ? 'finance.manage' : 'purchasing.receive';
  const denied = requirePermission(access, requiredPermission);
  if (denied) return fail(denied.error, denied.status);

  if (!(file instanceof File) || (!expenseId && !purchaseOrderId)) {
    return fail('Choose a receipt file and record.');
  }

  if (file.size > 10 * 1024 * 1024) {
    return fail('Receipt must be 10 MB or smaller.');
  }

  const allowedTypes = [
    'image/jpeg',
    'image/png',
    'image/webp',
    'application/pdf',
  ];

  if (!allowedTypes.includes(file.type)) {
    return fail('Use JPG, PNG, WEBP or PDF.');
  }

  const kind = expenseId ? 'expenses' : 'purchase-orders';
  const table = expenseId ? 'expenses' : 'purchase_orders';
  const id = expenseId || purchaseOrderId;

  const { data: record, error: recordError } = await db
    .from(table)
    .select('id')
    .eq('id', id)
    .eq('business_id', businessId)
    .single();

  if (recordError || !record) {
    return fail('Record not found.', 404);
  }

  const ext = file.name.split('.').pop()?.toLowerCase() || 'bin';

  const path = `${businessId}/${kind}/${id}/${crypto.randomUUID()}.${ext}`;

  const { error: uploadError } = await db.storage
    .from('waypoint-private-receipts')
    .upload(path, file, {
      contentType: file.type,
      upsert: false,
    });

  if (uploadError) {
    return fail(uploadError.message, 500);
  }

  // Insert into the correct table separately.
  // This prevents TypeScript from inferring an incompatible union.
  if (expenseId) {
    const { data, error } = await db
      .from('expense_receipts')
      .insert({
        business_id: businessId,
        expense_id: id,
        storage_path: path,
        file_name: file.name,
        content_type: file.type,
        file_size: file.size,
        uploaded_by: user.id,
      })
      .select('id,file_name,storage_path')
      .single();

    if (error) {
      await db.storage
        .from('waypoint-private-receipts')
        .remove([path]);

      return fail(error.message, 500);
    }

    return NextResponse.json({
      success: true,
      data,
    });
  }

  const { data, error } = await db
    .from('purchase_receipts')
    .insert({
      business_id: businessId,
      purchase_order_id: id,
      storage_path: path,
      file_name: file.name,
      content_type: file.type,
      file_size: file.size,
      uploaded_by: user.id,
    })
    .select('id,file_name,storage_path')
    .single();

  if (error) {
    await db.storage
      .from('waypoint-private-receipts')
      .remove([path]);

    return fail(error.message, 500);
  }

  return NextResponse.json({
    success: true,
    data,
  });
}

export async function GET(req: Request) {
  const access = await getWorkspaceAccess();
  const { db, user, businessId } = await getContext();

  if (!user) {
    return fail('Please sign in again.', 401);
  }

  if (!businessId) {
    return fail('No active workspace.', 403);
  }

  const url = new URL(req.url);

  const expenseId = url.searchParams.get('expenseId');
  const purchaseOrderId = url.searchParams.get('purchaseOrderId');

  if (!expenseId && !purchaseOrderId) {
    return fail('Record is required.');
  }

  const denied = requirePermission(access, expenseId ? 'finance.view' : 'purchasing.view');
  if (denied) return fail(denied.error, denied.status);

  const table = expenseId ? 'expense_receipts' : 'purchase_receipts';
  const column = expenseId ? 'expense_id' : 'purchase_order_id';
  const id = expenseId || purchaseOrderId;

  const { data: rows, error } = await db
    .from(table)
    .select('id,file_name,storage_path,created_at')
    .eq('business_id', businessId)
    .eq(column, id)
    .order('created_at', { ascending: false });

  if (error) {
    return fail(error.message, 500);
  }

  const data = await Promise.all(
    (rows || []).map(async (row: any) => {
      const { data: signedUrlData } = await db.storage
        .from('waypoint-private-receipts')
        .createSignedUrl(row.storage_path, 300);

      return {
        ...row,
        url: signedUrlData?.signedUrl || null,
      };
    })
  );

  return NextResponse.json({ data });
}
