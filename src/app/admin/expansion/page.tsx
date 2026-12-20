'use client';
import { useEffect, useState } from 'react';
import { Check, ExternalLink, FileText, Loader2, RefreshCw, X } from 'lucide-react';

type Row = { id: string; business_id: string; businesses: { name: string } | null; bundle_code: string; branch_quantity: number; staff_quantity: number; amount_php: number; payment_method: string | null; payment_reference: string | null; payment_date: string | null; receipt_url: string | null; status: string; created_at: string };
const labels: Record<string, string> = { branch_only: 'Additional branch', staff_only: 'Additional staff', branch_starter: 'Branch Starter', branch_growth: 'Branch Growth', branch_plus: 'Branch Plus' };

export default function ExpansionAdminPage() {
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  async function load() {
    setLoading(true); setError('');
    try { const r = await fetch('/api/admin/expansion', { cache: 'no-store' }); const j = await r.json(); if (!r.ok) throw new Error(j.error || 'Unable to load requests.'); setRows(j.requests || []); }
    catch (e) { setError(e instanceof Error ? e.message : 'Unable to load requests.'); }
    finally { setLoading(false); }
  }
  useEffect(() => { load(); }, []);
  async function review(row: Row, decision: 'approve' | 'reject') {
    setBusy(row.id); setError(''); setNotice('');
    try { const r = await fetch('/api/admin/expansion', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: row.id, decision }) }); const j = await r.json(); if (!r.ok) throw new Error(j.error || 'Review failed.'); setNotice(`Request ${decision === 'approve' ? 'approved and entitlements activated' : 'rejected'}.`); await load(); }
    catch (e) { setError(e instanceof Error ? e.message : 'Review failed.'); }
    finally { setBusy(''); }
  }
  return <main className="mx-auto max-w-[1400px] px-5 py-8 sm:px-8">
    <p className="text-[10px] font-extrabold uppercase tracking-[.16em] text-[#087a4b]">Platform administration</p>
    <div className="mt-2 flex items-center justify-between gap-3"><div><h1 className="font-[Manrope] text-3xl font-extrabold">Expansion requests</h1><p className="mt-2 text-sm text-[#718078]">Review add-on payments and verify receipts before activating branch or staff capacity.</p></div><button onClick={load} aria-label="Refresh requests" className="rounded-xl border border-[#e2e9e3] bg-white p-3"><RefreshCw size={16}/></button></div>
    {error && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}{notice && <p role="status" className="mt-4 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}
    <section className="mt-6 overflow-hidden rounded-2xl border border-[#e2e9e3] bg-white">
      {loading ? <p className="p-8 text-sm text-[#718078]">Loading requests…</p> : !rows.length ? <p className="p-10 text-center text-sm text-[#87948b]">No expansion requests yet.</p> : <div className="divide-y divide-[#edf1ed]">{rows.map(row => <article key={row.id} className="p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4"><div className="min-w-[240px] flex-1"><div className="flex flex-wrap items-center gap-2"><h2 className="text-sm font-extrabold text-[#26372d]">{row.businesses?.name || 'Workspace'} · {labels[row.bundle_code] || row.bundle_code}</h2><span className={`rounded-full px-3 py-1 text-[10px] font-bold capitalize ${row.status === 'pending' ? 'bg-amber-50 text-amber-800' : row.status === 'active' ? 'bg-emerald-50 text-emerald-700' : 'bg-[#f1f3f1] text-[#718078]'}`}>{row.status}</span></div><p className="mt-2 text-xs text-[#718078]">{row.branch_quantity} additional branch(es) · {row.staff_quantity} additional staff seat(s)</p><p className="mt-1 font-[Manrope] text-xl font-extrabold text-[#087a4b]">₱{Number(row.amount_php).toLocaleString('en-PH', { minimumFractionDigits: 2 })}</p></div>
          <div className="flex flex-wrap gap-2">{row.receipt_url && <a href={row.receipt_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-lg border border-[#dfe8e1] px-3 py-2 text-xs font-bold text-[#365143] hover:bg-[#f5faf5]"><FileText size={14}/> View receipt <ExternalLink size={12}/></a>}{row.status === 'pending' && <><button disabled={!!busy} onClick={() => review(row, 'approve')} className="inline-flex items-center gap-1 rounded-lg bg-[#087a4b] px-3 py-2 text-xs font-bold text-white disabled:opacity-50">{busy === row.id ? <Loader2 className="animate-spin" size={13}/> : <Check size={13}/>}Approve</button><button disabled={!!busy} onClick={() => review(row, 'reject')} className="inline-flex items-center gap-1 rounded-lg border border-[#e2e9e3] px-3 py-2 text-xs font-bold text-[#718078] disabled:opacity-50"><X size={13}/>Reject</button></>}</div></div>
        <div className="mt-4 grid gap-3 rounded-xl bg-[#f8faf8] p-4 text-xs sm:grid-cols-3"><div><span className="text-[#89968e]">Payment method</span><p className="mt-1 font-bold text-[#35463b]">{row.payment_method || '—'}</p></div><div><span className="text-[#89968e]">Transaction reference</span><p className="mt-1 break-all font-bold text-[#35463b]">{row.payment_reference || '—'}</p></div><div><span className="text-[#89968e]">Payment date</span><p className="mt-1 font-bold text-[#35463b]">{row.payment_date ? new Date(`${row.payment_date}T00:00:00`).toLocaleDateString('en-PH') : 'Not provided'}</p></div></div>
        <p className="mt-3 text-[10px] text-[#98a39c]">Submitted {new Date(row.created_at).toLocaleString('en-PH')}</p>
      </article>)}</div>}
    </section>
  </main>;
}
