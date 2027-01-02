import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { createClient } from '@/lib/supabase/server';
import { getWorkspaceAccess, getAccessibleBranches, requirePermission } from '@/lib/workspace/access';

const fail = (message: string, status = 400) => NextResponse.json({ error: message }, { status });
const num = (v: unknown) => Number(v);
const validAmount = (v: unknown) => Number.isFinite(num(v)) && num(v) >= 0;

export async function POST(request: Request) {
  const access = await getWorkspaceAccess();
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return fail('Please sign in again.', 401);

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== 'object') return fail('Invalid request.');
  const { data: membership, error: membershipError } = await supabase
    .from('business_memberships').select('business_id,id,status')
    .eq('user_id', user.id).eq('status', 'active').limit(1).maybeSingle();
  if (membershipError || !membership) return fail('No active business workspace was found.', 403);
  const businessId = membership.business_id;
  const required = body.kind === 'expense' || body.kind === 'opening-balance' ? 'finance.manage' : body.kind === 'product' ? 'inventory.manage' : body.kind === 'sale' || body.kind === 'daily-summary' || body.kind === 'customer' ? 'sales.manage' : '';
  const denied = required ? requirePermission(access, required) : null;
  if (denied) return fail(denied.error, denied.status);
  const createdBy = user.id;
  const accessibleBranches = access ? await getAccessibleBranches(access) : [];
  const cookieStore = await cookies();
  const selectedBranchId = cookieStore.get('waypoint_branch_id')?.value || '';
  const defaultBranch = accessibleBranches.find((branch:any)=>branch.id===selectedBranchId);
  if (['product','sale','daily-summary'].includes(String(body.kind)) && !defaultBranch) return fail('Choose a specific branch before saving this entry. All Branches is a viewing context, not a transaction destination.', 400);

  if (body.kind === 'product') {
    const name = String(body.name || '').trim();
    const unit = String(body.unit || 'unit').trim();
    const cost = num(body.unitCost || 0), price = num(body.sellingPrice || 0), opening = num(body.openingStock || 0), reorder = num(body.reorderLevel || 0);
    if (!name) return fail('Enter a product name.');
    if (![cost, price, opening, reorder].every(Number.isFinite) || [cost, price, opening, reorder].some(v => v < 0)) return fail('Enter valid non-negative product amounts and quantities.');
    const branch = defaultBranch;
    if (!branch) return fail('No active branch is assigned to your account. Ask your workspace administrator to assign one. ', 403);
    const { data: product, error } = await supabase.from('products').insert({ business_id: businessId, name, sku: String(body.sku || '').trim() || null, description: String(body.description || '').trim() || null, unit_cost: cost, selling_price: price, unit_name: unit }).select('id').single();
    if (error || !product) return fail(error?.message || 'Could not save product.');
    const { error: stockError } = await supabase.from('inventory_records').insert({ business_id: businessId, branch_id: branch.id, product_id: product.id, quantity_on_hand: opening, reorder_level: reorder });
    if (stockError) { await supabase.from('products').delete().eq('id', product.id).eq('business_id', businessId); return fail(stockError.message); }
    if (opening > 0) {
      const { error: movementError } = await supabase.from('inventory_movements').insert({ business_id: businessId, branch_id: branch.id, product_id: product.id, movement_type: 'opening', quantity_delta: opening, notes: 'Opening stock entered during manual setup', created_by: createdBy });
      if (movementError) return fail(`Product and stock were saved, but the opening movement could not be recorded: ${movementError.message}`);
    }
    return NextResponse.json({ success: true, message: 'Product and opening stock saved.' });
  }

  if (body.kind === 'sale') {
    const amount = num(body.amount), date = String(body.date || '');
    if (!validAmount(amount) || amount <= 0 || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return fail('Enter a valid sales amount and date.');
    if (!defaultBranch) return fail('No active branch is assigned to your account. Ask your workspace administrator to assign one.', 403);
    const { error } = await supabase.from('sales').insert({ business_id: businessId, branch_id: defaultBranch.id, transaction_date: new Date(`${date}T12:00:00+08:00`).toISOString(), subtotal: amount, total_amount: amount, payment_method: String(body.paymentMethod || 'cash').toLowerCase(), external_reference: String(body.reference || '').trim() || null });
    if (error) return fail(error.message);
    return NextResponse.json({ success: true, message: 'Sales transaction recorded.' });
  }

  if (body.kind === 'daily-summary') {
    const date = String(body.date || ''), entries = Array.isArray(body.entries) ? body.entries : [];
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || entries.length === 0 || entries.length > 8) return fail('Choose a date and enter at least one payment-method total.');
    const allowed = new Set(['cash','gcash','maya','bank_transfer','card','other']);
    if (!defaultBranch) return fail('No active branch is assigned to your account. Ask your workspace administrator to assign one.', 403);
    const rows = entries.filter((e: any) => validAmount(e.amount) && num(e.amount) > 0 && allowed.has(String(e.method))).map((e: any) => ({ business_id: businessId, branch_id: defaultBranch.id, transaction_date: new Date(`${date}T12:00:00+08:00`).toISOString(), subtotal: num(e.amount), total_amount: num(e.amount), payment_method: e.method, external_reference: `DAILY-SUMMARY-${date}-${e.method}-${crypto.randomUUID()}` }));
    if (!rows.length) return fail('Enter at least one amount greater than zero.');
    const { error } = await supabase.from('sales').insert(rows);
    if (error) return fail(error.message);
    return NextResponse.json({ success: true, message: `Daily sales summary recorded: ${rows.length} payment method${rows.length === 1 ? '' : 's'}.` });
  }

  if (body.kind === 'expense') {
    const amount = num(body.amount), category = String(body.category || '').trim(), description = String(body.description || '').trim(), date = String(body.date || '');
    const scope = body.expenseScope === 'business' ? 'business' : 'branch';
    const requestedBranchId = String(body.branchId || (scope === 'branch' ? defaultBranch?.id || '' : ''));
    const expenseBranch = scope === 'branch' ? accessibleBranches.find((branch:any)=>branch.id===requestedBranchId) : null;
    if (!validAmount(amount) || amount <= 0 || !category || !description || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return fail('Complete the expense category, description, amount, and date.');
    if (scope === 'branch' && !expenseBranch) return fail('Choose a branch you are authorized to access for this expense.', 403);
    const { error } = await supabase.from('expenses').insert({ business_id: businessId, branch_id: scope === 'branch' ? expenseBranch!.id : null, category, description, amount, expense_date: date, payment_method: String(body.paymentMethod || 'cash').toLowerCase(), created_by: createdBy });
    if (error) return fail(error.message);
    return NextResponse.json({ success: true, message: scope === 'branch' ? `Expense recorded for ${expenseBranch!.name}.` : 'Business-wide expense recorded.' });
  }

  if (body.kind === 'opening-balance') {
    const allowed = new Set(['cash_on_hand','accounts_receivable','accounts_payable','other_asset','other_liability']);
    const balanceType = String(body.balanceType || ''), amount = num(body.amount), date = String(body.date || '');
    if (!allowed.has(balanceType) || !validAmount(amount) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return fail('Choose a balance type, enter a valid amount, and select an as-of date.');
    const { error } = await supabase.from('business_opening_balances').insert({ business_id: businessId, balance_type: balanceType, amount, as_of_date: date, notes: String(body.notes || '').trim() || null, created_by: createdBy });
    if (error) return fail(error.message);
    return NextResponse.json({ success: true, message: 'Opening balance saved. It is recorded as a starting position, not new sales revenue.' });
  }

  if (body.kind === 'customer') {
    const name = String(body.name || '').trim();
    if (!name) return fail('Enter the customer name.');
    const { error } = await supabase.from('customers').insert({ business_id: businessId, name, email: String(body.email || '').trim() || null, phone: String(body.phone || '').trim() || null });
    if (error) return fail(error.message);
    return NextResponse.json({ success: true, message: 'Customer added.' });
  }
  return fail('Unsupported entry type.');
}
