'use client';

import { useConfirmAction } from '@/components/feedback-provider';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus, PackageCheck, LoaderCircle, RefreshCw, Search, X, FileText } from 'lucide-react';

type Product = { id: string; name: string; unit_cost: number };
type Supplier = { id: string; name: string };
type PurchaseOrder = {
  id: string;
  branch_id: string;
  order_number: string;
  order_date: string;
  expected_delivery_date: string | null;
  status: string;
  total_amount: number;
  notes: string | null;
  suppliers?: { name?: string } | null;
  branches?: { name?: string } | null;
  purchase_order_items?: Array<{
    id: string;
    product_id: string | null;
    description: string;
    quantity_ordered: number;
    quantity_received: number;
    unit_cost: number;
  }>;
};

const STATUS_OPTIONS = [
  { value: 'all', label: 'All statuses' },
  { value: 'submitted', label: 'Pending' },
  { value: 'approved', label: 'Approved' },
  { value: 'partially_received', label: 'Partially received' },
  { value: 'received', label: 'Received' },
  { value: 'cancelled', label: 'Cancelled' },
  { value: 'draft', label: 'Draft' },
];

export function PurchasingWorkspace({
  products,
  suppliers,
  canManage = true,
  canReceive = true,
  branches = [],
  selectedBranchId = '',
}: {
  products: Product[];
  suppliers: Supplier[];
  canManage?: boolean;
  canReceive?: boolean;
  branches?: Array<{ id: string; name: string }>;
  selectedBranchId?: string;
}) {
  const confirmAction = useConfirmAction();
  const [orders, setOrders] = useState<PurchaseOrder[]>([]);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [supplier, setSupplier] = useState('');
  const [destinationBranchId, setDestinationBranchId] = useState(selectedBranchId);
  const [expected, setExpected] = useState('');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState([{ productId: '', quantity: '1', unitCost: '' }]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const isAllBranches = !selectedBranchId || selectedBranchId === 'all';

  useEffect(() => {
    setDestinationBranchId(selectedBranchId && selectedBranchId !== 'all' ? selectedBranchId : '');
  }, [selectedBranchId]);
  const [receiptOrderId, setReceiptOrderId] = useState('');
  const [receiptList, setReceiptList] = useState<any[]>([]);

  const peso = (amount: number) =>
    new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' }).format(Number(amount) || 0);

  const load = useCallback(async (showRefresh = false) => {
    if (showRefresh) setRefreshing(true);
    else setLoading(true);
    try {
      const params = new URLSearchParams({ kind: 'purchasing', page: '1', pageSize: '100', search, status });
      const response = await fetch(`/api/workspace/operations?${params.toString()}`, { cache: 'no-store' });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Unable to load purchase history.');
      setOrders(result.data || []);
      setError('');
    } catch (cause: any) {
      setError(cause?.message || 'Unable to load purchase history.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [search, status]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 250);
    return () => window.clearTimeout(timer);
  }, [load]);

  const total = useMemo(
    () => lines.reduce((sum, line) => sum + (Number(line.quantity) || 0) * (Number(line.unitCost) || 0), 0),
    [lines],
  );

  function updateLine(index: number, key: 'productId' | 'quantity' | 'unitCost', value: string) {
    setLines(current => current.map((line, itemIndex) => itemIndex === index ? { ...line, [key]: value } : line));
  }

  async function create(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const response = await fetch('/api/workspace/operations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'create-purchase-order',
          supplierId: supplier || null,
          branchId: isAllBranches ? destinationBranchId : selectedBranchId,
          expectedDate: expected || null,
          notes,
          items: lines.map(line => ({ product_id: line.productId, quantity: line.quantity, unit_cost: line.unitCost })),
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Unable to create purchase order.');
      setMessage('Purchase order created successfully.');
      setSupplier('');
      setExpected('');
      setNotes('');
      setLines([{ productId: '', quantity: '1', unitCost: '' }]);
      setShowCreate(false);
      await load(true);
    } catch (cause: any) {
      setError(cause?.message || 'Unable to create purchase order.');
    } finally {
      setBusy(false);
    }
  }

  async function openReceipts(orderId: string) {
    setReceiptOrderId(orderId);
    const response = await fetch(`/api/workspace/receipts?purchaseOrderId=${encodeURIComponent(orderId)}`, { cache: 'no-store' });
    const result = await response.json();
    setReceiptList(result.data || []);
  }

  async function uploadReceipt(file?: File) {
    if (!file || !receiptOrderId) return;
    const formData = new FormData();
    formData.append('file', file);
    formData.append('purchaseOrderId', receiptOrderId);
    const response = await fetch('/api/workspace/receipts', { method: 'POST', body: formData });
    const result = await response.json();
    if (!response.ok) {
      setError(result.error || 'Unable to upload supplier document.');
      return;
    }
    setMessage('Supplier document uploaded privately.');
    await openReceipts(receiptOrderId);
  }

  async function receive(order: PurchaseOrder) {
    const outstanding = (order.purchase_order_items || []).filter(
      item => Number(item.quantity_ordered) > Number(item.quantity_received),
    );
    if (!outstanding.length) return;
    const items = outstanding.map(item => ({
      item_id: item.id,
      quantity: Number(item.quantity_ordered) - Number(item.quantity_received),
    }));
    const confirmed = await confirmAction({
      title: 'Receive purchase order?',
      message: `Receive all outstanding quantities for ${order.order_number}? This will increase inventory balances.`,
      confirmLabel: 'Receive stock',
      variant: 'warning',
    });
    if (!confirmed) return;
    const response = await fetch('/api/workspace/operations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'receive-purchase-order', orderId: order.id, items, notes: 'Received in full' }),
    });
    const result = await response.json();
    if (!response.ok) {
      setError(result.error || 'Unable to receive purchase order.');
      return;
    }
    setMessage('Stock received and inventory updated.');
    await load(true);
  }

  const statusLabel = (value: string) =>
    STATUS_OPTIONS.find(option => option.value === value)?.label || value.replaceAll('_', ' ');

  return (
    <main className="mx-auto max-w-[1400px] px-5 pb-20 pt-8 sm:px-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[.16em] text-[#16804d]">Inventory operations</p>
          <h1 className="mt-2 text-3xl font-extrabold text-[#17251e]">Purchasing &amp; receiving</h1>
          <p className="mt-2 text-sm text-[#718078]">Review purchase history, track deliveries and receive stock into your inventory.</p>
        </div>
        {canManage && (
          <button onClick={() => { setError(''); setShowCreate(true); }} className="btn inline-flex items-center gap-2">
            <Plus size={16} /> Create purchase order
          </button>
        )}
      </div>

      {error && <p role="alert" className="mt-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
      {message && <p role="status" className="mt-4 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{message}</p>}

      <section className="panel mt-6 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-extrabold text-[#26372d]">Purchase order history</h2>
            <p className="mt-1 text-xs text-[#87938c]">
              {loading ? 'Loading purchase orders…' : `${orders.length} purchase orders shown`}
            </p>
          </div>
          <button onClick={() => void load(true)} disabled={refreshing} className="rounded-lg border p-2 text-[#526258] disabled:opacity-50" aria-label="Refresh purchase history">
            <RefreshCw size={16} className={refreshing ? 'animate-spin' : ''} />
          </button>
        </div>

        <div className="mt-4 grid gap-3 md:grid-cols-[minmax(220px,1fr)_220px]">
          <div className="flex min-w-0 items-center gap-2 rounded-xl border border-[#dfe7e1] bg-white px-3 focus-within:border-[#16804d] focus-within:ring-2 focus-within:ring-[#16804d]/10">
            <Search size={16} aria-hidden="true" className="shrink-0 text-[#87938c]" />
            <input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search PO number…" className="!h-11 min-w-0 w-full border-0 bg-transparent p-0 text-sm outline-none ring-0 focus:border-0 focus:outline-none focus:ring-0" aria-label="Search purchase orders" />
          </div>
          <select value={status} onChange={event => setStatus(event.target.value)} className="field w-full" aria-label="Filter by purchase order status">
            {STATUS_OPTIONS.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
        </div>

        <div className="mt-4 space-y-3">
          {loading ? (
            <div className="rounded-xl border border-dashed p-10 text-center text-sm text-[#87938c]">Loading your purchase history…</div>
          ) : orders.length ? orders.map(order => {
            const items = order.purchase_order_items || [];
            const ordered = items.reduce((sum, item) => sum + Number(item.quantity_ordered || 0), 0);
            const received = items.reduce((sum, item) => sum + Number(item.quantity_received || 0), 0);
            return (
              <article key={order.id} className="rounded-xl border border-[#e7ede8] p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-bold text-[#26372d]">{order.order_number}</p>
                    <p className="mt-1 text-xs text-[#829188]">
                      {order.suppliers?.name || 'No supplier'} · Ordered {order.order_date ? new Date(`${order.order_date}T00:00:00`).toLocaleDateString('en-PH') : '—'}
                    </p>
                    <p className="mt-1 text-xs text-[#829188]">Branch: {order.branches?.name || 'Branch unavailable'}</p>
                  </div>
                  <div className="text-right">
                    <span className="rounded-full bg-[#eff7f0] px-3 py-1 text-[10px] font-bold capitalize text-[#16764b]">{statusLabel(order.status)}</span>
                    <p className="mt-2 font-extrabold text-[#087a4b]">{peso(Number(order.total_amount))}</p>
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#edf1ed] pt-3 text-xs text-[#718078]">
                  <span>{items.length} line items · {received} of {ordered} units received</span>
                  <span>{order.expected_delivery_date ? `Expected ${new Date(`${order.expected_delivery_date}T00:00:00`).toLocaleDateString('en-PH')}` : 'No expected delivery date'}</span>
                </div>
                {items.length > 0 && (
                  <details className="mt-3">
                    <summary className="cursor-pointer text-xs font-bold text-[#087a4b]">View ordered items</summary>
                    <div className="mt-2 space-y-2 rounded-lg bg-[#f8faf8] p-3">
                      {items.map(item => (
                        <div key={item.id} className="flex flex-wrap justify-between gap-2 text-xs">
                          <span className="text-[#526258]">{item.description}</span>
                          <span className="font-semibold text-[#26372d]">{item.quantity_received} / {item.quantity_ordered} received · {peso(Number(item.unit_cost))} each</span>
                        </div>
                      ))}
                    </div>
                  </details>
                )}
                <div className="mt-3 flex flex-wrap gap-2">
                  {canReceive && (
                    <button onClick={() => void openReceipts(order.id)} className="inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-bold text-[#087a4b]">
                      <FileText size={14} /> Supplier documents
                    </button>
                  )}
                  {canReceive && ['submitted', 'approved', 'partially_received'].includes(order.status) && (
                    <button onClick={() => void receive(order)} className="inline-flex items-center gap-2 rounded-lg bg-[#07543e] px-3 py-2 text-xs font-bold text-white">
                      <PackageCheck size={14} /> Receive outstanding stock
                    </button>
                  )}
                </div>
                {receiptOrderId === order.id && (
                  <div className="mt-3 rounded-lg bg-[#f7fbf7] p-3">
                    <div className="flex items-center justify-between">
                      <strong className="text-xs">Order documents</strong>
                      <button onClick={() => setReceiptOrderId('')} className="text-xs" aria-label="Close documents">Close</button>
                    </div>
                    <input className="mt-2 block w-full text-xs" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={event => void uploadReceipt(event.target.files?.[0])} />
                    <div className="mt-2 space-y-1">
                      {receiptList.map(file => (
                        <div key={file.id} className="flex justify-between gap-2 text-xs">
                          <span className="truncate">{file.file_name}</span>
                          {file.url && <a href={file.url} target="_blank" rel="noreferrer" className="font-bold text-[#087a4b]">View</a>}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </article>
            );
          }) : (
            <div className="rounded-xl border border-dashed p-10 text-center">
              <PackageCheck className="mx-auto text-[#9aa79e]" size={28} />
              <p className="mt-3 font-semibold text-[#526258]">{search || status !== 'all' ? 'No matching purchase orders' : 'No purchase orders found'}</p>
              <p className="mt-1 text-sm text-[#87938c]">
                {search || status !== 'all' ? 'Try changing your search or status filter.' : 'If you have placed orders before, check that you are viewing the correct workspace and branch.'}
              </p>
            </div>
          )}
        </div>
      </section>

      {showCreate && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/45 p-4" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget && !busy) setShowCreate(false); }}>
          <section role="dialog" aria-modal="true" aria-labelledby="create-po-title" className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white shadow-2xl">
            <div className="sticky top-0 flex items-start justify-between border-b bg-white px-6 py-5">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[.16em] text-[#16804d]">Inventory operations</p>
                <h2 id="create-po-title" className="mt-1 text-xl font-extrabold text-[#26372d]">Create purchase order</h2>
                <p className="mt-1 text-xs text-[#87938c]">Add products and quantities to order from a supplier.</p>
              </div>
              <button type="button" onClick={() => setShowCreate(false)} disabled={busy} className="rounded-lg p-2 text-[#718078]" aria-label="Close dialog"><X size={18} /></button>
            </div>
            <form onSubmit={create} className="space-y-4 px-6 py-5">
              {isAllBranches ? (
                <label className="block text-xs font-semibold text-[#526258]">
                  Destination branch <span className="text-rose-600">*</span>
                  <select required className="field mt-1" value={destinationBranchId} onChange={event => setDestinationBranchId(event.target.value)}>
                    <option value="">Select destination branch</option>
                    {branches.map(branch => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
                  </select>
                  <span className="mt-1 block text-[11px] font-normal text-[#87938c]">Choose where the purchase order and received stock will be recorded.</span>
                </label>
              ) : (
                <div className="rounded-xl border border-[#dcebe0] bg-[#f4faf5] px-4 py-3">
                  <p className="text-[10px] font-bold uppercase tracking-wide text-[#16804d]">Branch</p>
                  <p className="mt-1 text-sm font-semibold text-[#26372d]">{branches.find(branch => branch.id === selectedBranchId)?.name || 'Selected branch'}</p>
                </div>
              )}
              <label className="block text-xs font-semibold text-[#526258]">Supplier
                <select required className="field mt-1" value={supplier} onChange={event => setSupplier(event.target.value)}>
                  <option value="">Select supplier</option>
                  {suppliers.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
                </select>
              </label>
              <label className="block text-xs font-semibold text-[#526258]">Expected delivery
                <input type="date" className="field mt-1" value={expected} onChange={event => setExpected(event.target.value)} />
              </label>
              {lines.map((line, index) => (
                <div key={index} className="rounded-xl border border-[#e7ede8] p-3">
                  <label className="block text-xs font-semibold text-[#526258]">Product
                    <select required className="field mt-1" value={line.productId} onChange={event => updateLine(index, 'productId', event.target.value)}>
                      <option value="">Select product</option>
                      {products.map(product => <option key={product.id} value={product.id}>{product.name}</option>)}
                    </select>
                  </label>
                  <div className="mt-2 grid grid-cols-2 gap-3">
                    <label className="text-xs font-semibold text-[#526258]">Quantity
                      <input required type="number" min="0.0001" step="0.0001" className="field mt-1" value={line.quantity} onChange={event => updateLine(index, 'quantity', event.target.value)} />
                    </label>
                    <label className="text-xs font-semibold text-[#526258]">Unit cost
                      <input required type="number" min="0" step="0.01" className="field mt-1" value={line.unitCost} onChange={event => updateLine(index, 'unitCost', event.target.value)} />
                    </label>
                  </div>
                  {lines.length > 1 && <button type="button" onClick={() => setLines(current => current.filter((_, itemIndex) => itemIndex !== index))} className="mt-2 text-xs font-semibold text-rose-600">Remove item</button>}
                </div>
              ))}
              <button type="button" onClick={() => setLines(current => [...current, { productId: '', quantity: '1', unitCost: '' }])} className="text-xs font-bold text-[#087a4b]">+ Add another product</button>
              <label className="block text-xs font-semibold text-[#526258]">Notes
                <textarea className="field mt-1" rows={3} value={notes} onChange={event => setNotes(event.target.value)} />
              </label>
              <div className="flex justify-between border-t pt-4 text-sm"><span className="text-[#718078]">Estimated total</span><strong>{peso(total)}</strong></div>
              <div className="flex justify-end gap-2">
                <button type="button" disabled={busy} onClick={() => setShowCreate(false)} className="rounded-xl border px-4 py-2.5 text-sm font-semibold text-[#526258]">Cancel</button>
                <button disabled={busy || !products.length || (isAllBranches && !destinationBranchId)} className="btn inline-flex min-w-40 justify-center">
                  {busy ? <LoaderCircle className="animate-spin" size={16} /> : <Plus size={16} />} Create purchase order
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </main>
  );
}
