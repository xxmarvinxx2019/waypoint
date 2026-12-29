'use client';

import { FormEvent, useEffect, useMemo, useState } from 'react';
import { Check, X, RefreshCw, Plus, Search, RotateCcw, AlertCircle } from 'lucide-react';

type Branch = { id: string; name: string };
type SaleItem = { id: string; product_name_snapshot: string; quantity: number };
type Sale = { id: string; branch_id: string; external_reference?: string | null; total_amount: number; sale_items: SaleItem[] };
type Adjustment = { id: string; sale_id: string; adjustment_type: string; status: string; amount: number; reason: string; refund_method?: string | null; created_at: string; sales?: { external_reference?: string | null }; sale_adjustment_items?: unknown[] };

const peso = (value: number) => new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' }).format(value || 0);
const field = 'field mt-1 w-full';
const label = 'block text-xs font-semibold text-[#526258]';

export function SalesAdjustments() {
  const [rows, setRows] = useState<Adjustment[]>([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyLoadError, setHistoryLoadError] = useState('');
  const [salesLoading, setSalesLoading] = useState(true);
  const [sales, setSales] = useState<Sale[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [selectedBranchId, setSelectedBranchId] = useState('');
  const [headerBranchId, setHeaderBranchId] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [saleId, setSaleId] = useState('');
  const [kind, setKind] = useState('return');
  const [reason, setReason] = useState('');
  const [returnQuantities, setReturnQuantities] = useState<Record<string, string>>({});
  const [refundMethod, setRefundMethod] = useState('cash');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [search, setSearch] = useState('');

  async function loadHistory() {
    setHistoryLoading(true);
    setHistoryLoadError('');
    try {
      const response = await fetch('/api/workspace/operations?kind=adjustments', { cache: 'no-store' });
      const result = await response.json();
      if (response.ok) {
        setRows(result.data || []);
      } else {
        const message = result.error || 'Unable to load adjustment history.';
        setHistoryLoadError(message);
        setError(message);
      }
    } catch {
      const message = 'Unable to load adjustment history. Check your connection and try again.';
      setHistoryLoadError(message);
      setError(message);
    } finally {
      setHistoryLoading(false);
    }
  }

  async function loadSalesAndBranches() {
    setSalesLoading(true);
    try {
      const [salesResponse, contextResponse] = await Promise.all([
        fetch('/api/workspace/operations?kind=sales-for-adjustment&pageSize=100', { cache: 'no-store' }),
        fetch('/api/workspace/operations?kind=adjustment-context', { cache: 'no-store' }),
      ]);
      const [salesResult, contextResult] = await Promise.all([salesResponse.json(), contextResponse.json()]);
      if (salesResponse.ok) setSales(salesResult.data || []);
      else setError(salesResult.error || 'Unable to load completed sales.');
      if (contextResponse.ok) {
        setBranches(contextResult.branches || []);
        setHeaderBranchId(contextResult.selectedBranchId || '');
        setSelectedBranchId(contextResult.selectedBranchId || '');
      } else setError(contextResult.error || 'Unable to load accessible branches.');
    } catch {
      setError('Unable to load completed sales and branch information. Check your connection and try again.');
    } finally {
      setSalesLoading(false);
    }
  }

  useEffect(() => {
    void Promise.all([loadHistory(), loadSalesAndBranches()]);

    const handleBranchContextChange = (event: Event) => {
      const customEvent = event as CustomEvent<{ branchId?: string | null }>;
      const nextBranchId = customEvent.detail?.branchId || '';
      setHeaderBranchId(nextBranchId);
      setSelectedBranchId(nextBranchId);
      setSaleId('');
      setReturnQuantities({});
      setError('');
      setHistoryLoading(true);
      setSalesLoading(true);
      // The branch-context endpoint has already persisted the cookie before
      // this event is dispatched, so these requests use the new context.
      void Promise.all([loadHistory(), loadSalesAndBranches()]);
    };

    window.addEventListener('waypoint:branch-context-changed', handleBranchContextChange);
    return () => window.removeEventListener('waypoint:branch-context-changed', handleBranchContextChange);
  }, []);

  const branchIsAll = !headerBranchId;
  const effectiveBranchId = branchIsAll ? selectedBranchId : headerBranchId;
  const visibleSales = useMemo(() => sales.filter(sale => sale.branch_id === effectiveBranchId), [sales, effectiveBranchId]);
  const selectedSale = visibleSales.find(sale => sale.id === saleId);
  const visibleRows = rows.filter(row => `${row.adjustment_type} ${row.status} ${row.reason} ${row.sales?.external_reference || row.sale_id}`.toLowerCase().includes(search.toLowerCase()));

  function openRequestModal() {
    setError(''); setMessage(''); setSaleId(''); setReason(''); setReturnQuantities({}); setKind('return'); setRefundMethod('cash');
    setSelectedBranchId(headerBranchId || ''); setModalOpen(true);
  }

  async function request(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!effectiveBranchId) { setError('Choose a branch before selecting a completed sale.'); return; }
    if (!selectedSale) { setError('Choose a completed sale from the selected branch.'); return; }
    setBusy('request'); setError('');
    const items = (selectedSale.sale_items || []).map(item => ({ sale_item_id: item.id, quantity: Number(returnQuantities[item.id] ?? item.quantity) })).filter(item => item.quantity > 0);
    const response = await fetch('/api/workspace/operations', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'request-adjustment', branchId: effectiveBranchId, saleId, adjustmentType: kind, reason, refundMethod: kind === 'return' ? null : refundMethod, items }),
    });
    const result = await response.json();
    if (!response.ok) setError(result.error || 'Unable to submit this request.');
    else { setModalOpen(false); setMessage('Adjustment request submitted for review.'); await loadHistory(); }
    setBusy('');
  }

  async function review(id: string, approve: boolean) {
    setBusy(id); setError('');
    const response = await fetch('/api/workspace/operations', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'review-adjustment', adjustmentId: id, approve, notes: approve ? 'Reviewed and approved' : 'Rejected after review' }) });
    const result = await response.json();
    if (!response.ok) setError(result.error || 'Unable to update this request.');
    else setMessage(approve ? 'Adjustment approved. Inventory and sale records updated where applicable.' : 'Adjustment rejected.');
    await loadHistory(); setBusy('');
  }

  return (
    <main className="mx-auto max-w-[1400px] px-5 pb-20 pt-8 sm:px-8">
      <p className="text-[10px] font-bold uppercase tracking-[.16em] text-[#16804d]">Sales controls</p>
      <div className="mt-2 flex flex-wrap items-end justify-between gap-4">
        <div><h1 className="text-3xl font-extrabold text-[#17251e]">Returns, refunds &amp; voids</h1><p className="mt-2 text-sm text-[#718078]">Review adjustment requests. Approved returns restore eligible inventory and all decisions are retained.</p></div>
        <button type="button" onClick={openRequestModal} disabled={salesLoading} className="btn inline-flex items-center gap-2 disabled:cursor-wait disabled:opacity-60"><Plus size={16}/> {salesLoading ? 'Loading sales…' : 'Create adjustment request'}</button>
      </div>

      {error && <div role="alert" className="mt-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700"><AlertCircle size={16} className="mt-0.5 shrink-0"/>{error}<button className="ml-auto" onClick={() => setError('')} aria-label="Dismiss error"><X size={16}/></button></div>}
      {message && <div role="status" className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800"><Check size={16}/>{message}<button className="ml-auto" onClick={() => setMessage('')} aria-label="Dismiss message"><X size={16}/></button></div>}

      <section className="panel mt-6 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b p-5"><div><h2 className="font-extrabold text-[#26372d]">Adjustment history</h2><p className="mt-1 text-xs text-[#87938c]">{historyLoading ? 'Loading adjustment records…' : `${rows.length} requests`}</p></div><div className="flex items-center gap-2"><div className="relative w-full sm:w-56"><Search size={15} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 z-10 -translate-y-1/2 text-[#87938c]"/><input className="field block w-full !pl-10 !pr-3" value={search} onChange={event => setSearch(event.target.value)} placeholder="Search requests" aria-label="Search adjustment requests"/></div><button type="button" onClick={loadHistory} disabled={busy !== '' || historyLoading} className="rounded-lg border p-2 disabled:opacity-50" aria-label="Refresh adjustment history"><RefreshCw size={16} className={historyLoading ? 'animate-spin' : ''}/></button></div></div>
        <div className="divide-y">{historyLoading ? <div role="status" aria-live="polite" className="space-y-4 p-5"><div className="flex items-center gap-3 text-sm font-medium text-[#526258]"><RefreshCw size={16} className="animate-spin text-[#16804d]"/> Loading return, refund and void records…</div>{[0,1,2].map(item => <div key={item} className="animate-pulse rounded-xl border border-[#edf1ed] p-4"><div className="h-3 w-32 rounded bg-[#e9efea]"/><div className="mt-3 h-3 w-2/3 rounded bg-[#eef2ee]"/><div className="mt-3 h-3 w-1/3 rounded bg-[#eef2ee]"/></div>)}</div> : historyLoadError ? <div className="p-10 text-center" role="alert"><AlertCircle className="mx-auto text-rose-500" size={24}/><p className="mt-3 text-sm font-semibold text-[#526258]">Could not load adjustment history</p><p className="mt-1 text-xs text-[#87938c]">{historyLoadError}</p><button type="button" onClick={loadHistory} className="mt-4 rounded-lg border px-3 py-2 text-xs font-semibold">Try again</button></div> : visibleRows.map(row => <article key={row.id} className="p-5"><div className="flex flex-wrap items-start justify-between gap-3"><div><div className="flex items-center gap-2"><strong className="capitalize text-[#26372d]">{row.adjustment_type}</strong><span className={`rounded-full px-2.5 py-1 text-[10px] font-bold capitalize ${row.status === 'approved' ? 'bg-emerald-50 text-emerald-700' : row.status === 'rejected' ? 'bg-rose-50 text-rose-700' : 'bg-amber-50 text-amber-700'}`}>{row.status}</span></div><p className="mt-1 text-xs text-[#829188]">{row.sales?.external_reference || row.sale_id} · {new Date(row.created_at).toLocaleString()}</p><p className="mt-3 text-sm text-[#526258]">{row.reason}</p><p className="mt-2 text-xs text-[#829188]">{row.sale_adjustment_items?.length || 0} item lines · {row.refund_method || 'No refund method specified'}</p></div><strong className="text-lg text-[#087a4b]">{peso(Number(row.amount))}</strong></div>{row.status === 'pending' && <div className="mt-4 flex gap-2"><button disabled={busy === row.id} onClick={() => review(row.id, true)} className="inline-flex items-center gap-2 rounded-lg bg-[#07543e] px-3 py-2 text-xs font-bold text-white"><Check size={14}/> Approve</button><button disabled={busy === row.id} onClick={() => review(row.id, false)} className="inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-bold text-[#7a4545]"><X size={14}/> Reject</button></div>}</article>)}{!historyLoading && !historyLoadError && !visibleRows.length && <div className="p-12 text-center"><RotateCcw className="mx-auto text-[#a0aaa3]" size={24}/><p className="mt-3 text-sm font-semibold text-[#526258]">{search ? 'No matching requests' : 'No return, refund or void requests yet.'}</p><p className="mt-1 text-xs text-[#87938c]">New adjustment requests will appear here for review.</p></div>}</div>
      </section>

      {modalOpen && <div className="fixed inset-0 z-[100] flex items-center justify-center bg-[#101a15]/50 p-3 backdrop-blur-[2px] sm:p-6" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget && busy !== 'request') setModalOpen(false); }}>
        <section role="dialog" aria-modal="true" aria-labelledby="adjustment-modal-title" className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[#e5ebe6] bg-white shadow-2xl">
          <div className="sticky top-0 z-10 flex items-start justify-between border-b border-[#edf1ed] bg-white px-5 py-4 sm:px-6"><div><p className="text-[10px] font-bold uppercase tracking-[.15em] text-[#16804d]">Sales controls</p><h2 id="adjustment-modal-title" className="mt-1 text-xl font-extrabold text-[#17251e]">Create adjustment request</h2><p className="mt-1 text-xs text-[#87938c]">Requests are reviewed before the sale or stock is changed.</p></div><button type="button" onClick={() => setModalOpen(false)} disabled={busy === 'request'} className="rounded-lg p-2 text-[#718078] hover:bg-[#f3f6f3]" aria-label="Close modal"><X size={19}/></button></div>
          <form onSubmit={request} className="space-y-4 p-5 sm:p-6">
            {branchIsAll && <label className={label}>Destination branch <span className="text-rose-600">*</span><select required className={field} value={selectedBranchId} onChange={event => { setSelectedBranchId(event.target.value); setSaleId(''); }}><option value="">Choose branch</option>{branches.map(branch => <option key={branch.id} value={branch.id}>{branch.name}</option>)}</select><span className="mt-1 block text-[11px] font-normal text-[#87938c]">Select the branch where the original sale was completed.</span></label>}
            {!branchIsAll && <div className="rounded-xl border border-[#dcebe1] bg-[#f4faf6] px-3 py-2"><p className="text-[10px] font-bold uppercase tracking-wide text-[#16804d]">Branch</p><p className="mt-0.5 text-sm font-semibold text-[#26372d]">{branches.find(branch => branch.id === headerBranchId)?.name || 'Selected branch'}</p></div>}
            <div className="grid gap-4 sm:grid-cols-2"><label className={label}>Completed sale <span className="text-rose-600">*</span><select required className={field} value={saleId} onChange={event => { setSaleId(event.target.value); setReturnQuantities({}); }} disabled={!effectiveBranchId || salesLoading}><option value="">{salesLoading ? 'Loading completed sales…' : effectiveBranchId ? 'Choose completed sale' : 'Choose a branch first'}</option>{visibleSales.map(sale => <option key={sale.id} value={sale.id}>{sale.external_reference || sale.id.slice(0, 8)} · {peso(Number(sale.total_amount))}</option>)}</select></label><label className={label}>Adjustment type<select className={field} value={kind} onChange={event => setKind(event.target.value)}><option value="return">Product return</option><option value="refund">Full remaining refund</option><option value="void">Void sale</option></select></label></div>
            {selectedSale && kind !== 'refund' && <div className="rounded-xl border border-[#e7ede8] p-3"><p className="text-xs font-bold text-[#35463b]">Items to return / restore</p><div className="mt-3 space-y-3">{(selectedSale.sale_items || []).map(item => <div key={item.id} className="grid grid-cols-[1fr_112px] items-center gap-3 text-xs"><span className="font-medium text-[#526258]">{item.product_name_snapshot}<span className="block text-[10px] text-[#87938c]">Sold quantity: {item.quantity}</span></span><input aria-label={`Return quantity for ${item.product_name_snapshot}`} className="field" type="number" min="0" max={item.quantity} step="0.0001" value={returnQuantities[item.id] ?? item.quantity} onChange={event => setReturnQuantities(current => ({ ...current, [item.id]: event.target.value }))}/></div>)}</div><p className="mt-3 text-[10px] text-[#829188]">Set a quantity to zero to exclude that line. Quantities cannot exceed what was sold.</p></div>}
            <label className={label}>Reason <span className="text-rose-600">*</span><textarea required minLength={3} className={`${field} min-h-24 resize-y`} value={reason} onChange={event => setReason(event.target.value)} placeholder="Explain why this adjustment is needed"/></label>
            {kind !== 'return' && <label className={label}>Refund method<select className={field} value={refundMethod} onChange={event => setRefundMethod(event.target.value)}><option value="cash">Cash</option><option value="gcash">GCash</option><option value="maya">Maya</option><option value="bank_transfer">Bank transfer</option><option value="other">Other</option></select></label>}
            <div className="rounded-xl bg-[#f6f8f6] p-3 text-[11px] leading-relaxed text-[#718078]">{kind === 'refund' ? 'Refunds the remaining refundable sale balance after approval.' : kind === 'void' ? 'Voids the sale and restores all sold inventory after approval.' : 'Only the selected quantities will be returned and eligible inventory restored after approval.'}</div>
            <div className="flex flex-col-reverse gap-2 border-t border-[#edf1ed] pt-4 sm:flex-row sm:justify-end"><button type="button" onClick={() => setModalOpen(false)} disabled={busy === 'request'} className="rounded-xl border border-[#dce4dd] px-4 py-2.5 text-sm font-semibold text-[#526258]">Cancel</button><button type="submit" disabled={busy === 'request' || !saleId || !effectiveBranchId} className="btn inline-flex items-center justify-center gap-2">{busy === 'request' ? 'Submitting…' : 'Submit for review'}</button></div>
          </form>
        </section>
      </div>}
    </main>
  );
}
