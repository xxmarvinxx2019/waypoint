'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, ArrowRight, Building2, CheckCircle2, Clock3, ReceiptText, ShieldCheck, Sparkles, Users } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';

type Bundle = { label: string; branches: number; staff: number; price: number };
type Entitlement = { included_branches: number; included_users: number; additional_branches: number; additional_users: number; branch_limit: number; user_limit: number; active_branches: number; active_users: number; pending_requests: number; subscription_status: string; subscription_end_date: string | null };
type RequestRow = { id: string; bundle_code: string; branch_quantity: number; staff_quantity: number; amount_php: number; status: string; payment_method: string | null; payment_reference: string | null; payment_date: string | null; created_at: string; starts_at?: string | null; expires_at?: string | null };
const money = (n: number) => `₱${Number(n).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default function ExpansionPage() {
  const [entitlement, setEntitlement] = useState<Entitlement | null>(null);
  const [businessId, setBusinessId] = useState('');
  const [bundles, setBundles] = useState<Record<string, Bundle>>({});
  const [requests, setRequests] = useState<RequestRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  async function load() {
    setLoading(true); setError('');
    try {
      const r = await fetch('/api/workspace/expansion', { cache: 'no-store' });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || 'Unable to load expansion options.');
      setBusinessId(j.businessId || ''); setEntitlement(j.entitlement); setBundles(j.bundles || {}); setRequests(j.requests || []);
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to load expansion options.'); }
    finally { setLoading(false); }
  }
  useEffect(() => { void load(); }, []);
  useEffect(() => {
    if (!businessId) return;
    const supabase = createClient();
    let active = true;
    let channel: ReturnType<typeof supabase.channel> | null = null;
    void supabase.auth.getUser().then(({ data: { user } }) => {
      if (!active || !user) return;
      channel = supabase.channel(`workspace-notifications:${businessId}:${user.id}`, { config: { private: true } })
        .on('broadcast', { event: 'notification_created' }, () => { if (active) void load(); })
        .subscribe();
    });
    return () => { active = false; if (channel) void supabase.removeChannel(channel); };
  }, [businessId]);

  return <main className="mx-auto max-w-[1240px] px-4 py-7 sm:px-7 lg:px-8">
    <Link href="/dashboard/team" className="inline-flex items-center gap-2 text-xs font-semibold text-[#718078] transition hover:text-[#087a4b]"><ArrowLeft size={14}/> Back to Team & branches</Link>
    <div className="mt-5"><p className="flex items-center gap-2 text-[10px] font-extrabold uppercase tracking-[.16em] text-[#087a4b]"><Sparkles size={14}/> Workspace add-ons</p><h1 className="mt-2 font-[Manrope] text-3xl font-extrabold tracking-tight text-[#17251e] sm:text-4xl">Expand your workspace</h1><p className="mt-2 max-w-2xl text-sm leading-6 text-[#718078]">Add branch capacity and team seats to your existing Waypoint subscription. Your add-ons follow your current subscription expiry.</p></div>
    {error && <div role="alert" className="mt-5 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>}
    {loading ? <div className="mt-10 text-sm text-[#718078]">Loading your workspace capacity…</div> : entitlement && <>
      <section className="mt-7 grid gap-3 sm:grid-cols-2">
        <Usage title="Active branches" value={entitlement.active_branches} limit={entitlement.branch_limit} included={entitlement.included_branches} additional={entitlement.additional_branches} icon={<Building2 size={17}/>} />
        <Usage title="Active team accounts" value={entitlement.active_users} limit={entitlement.user_limit} included={entitlement.included_users} additional={entitlement.additional_users} icon={<Users size={17}/>} />
      </section>
      <div className="mt-8 grid items-start gap-6 lg:grid-cols-[.82fr_1.18fr]">
        <aside className="rounded-3xl bg-[#0c2b20] p-6 text-white shadow-[0_18px_50px_rgba(12,43,32,.12)] sm:p-8">
          <p className="text-[10px] font-extrabold uppercase tracking-[.16em] text-[#c8f169]">Waypoint workspace expansion</p><h2 className="mt-4 font-[Manrope] text-3xl font-extrabold tracking-tight">Room to grow, without changing your plan.</h2><p className="mt-3 text-sm leading-6 text-white/70">Purchase only the additional capacity your business needs. Your existing workspace, users, records, and settings stay intact.</p>
          <div className="my-6 h-px bg-white/15"/><ul className="space-y-4 text-sm text-white/85"><li className="flex gap-3"><CheckCircle2 size={17} className="mt-0.5 shrink-0 text-[#c8f169]"/>Additional branch capacity for new locations</li><li className="flex gap-3"><CheckCircle2 size={17} className="mt-0.5 shrink-0 text-[#c8f169]"/>More team member seats for your staff</li><li className="flex gap-3"><CheckCircle2 size={17} className="mt-0.5 shrink-0 text-[#c8f169]"/>One payment review for each add-on purchase</li><li className="flex gap-3"><CheckCircle2 size={17} className="mt-0.5 shrink-0 text-[#c8f169]"/>Capacity activates after payment approval</li></ul>
          <div className="mt-7 rounded-2xl border border-white/15 bg-white/5 p-4"><p className="text-xs font-bold text-white">Your current subscription</p><p className="mt-1 text-sm text-white/70">{entitlement.subscription_end_date ? `Add-ons expire on ${new Date(`${entitlement.subscription_end_date}T00:00:00`).toLocaleDateString('en-PH', { year: 'numeric', month: 'long', day: 'numeric' })}.` : 'Add-ons align with your active subscription.'}</p></div>
        </aside>
        <section className="rounded-3xl border border-[#e2e9e3] bg-white p-5 shadow-sm sm:p-7">
          <div><p className="text-[10px] font-extrabold uppercase tracking-[.14em] text-[#087a4b]">Choose your expansion</p><h2 className="mt-2 font-[Manrope] text-2xl font-extrabold tracking-tight text-[#17251e]">Add-ons & bundles</h2><p className="mt-2 text-sm leading-6 text-[#718078]">Choose a package to continue to a dedicated, secure checkout page. You can review everything before submitting payment.</p></div>
          <div className="mt-5 grid gap-3 sm:grid-cols-2">{Object.entries(bundles).map(([code, bundle]) => <article key={code} className="rounded-2xl border border-[#e5ebe6] bg-white p-4 transition hover:border-[#b9cbbd] hover:shadow-sm">
            <div className="flex items-start justify-between gap-2"><div><h3 className="font-[Manrope] text-sm font-extrabold text-[#26372d]">{bundle.label}</h3><p className="mt-1 text-[10px] text-[#87948b]">Annual add-on</p></div>{code === 'branch_starter' && <span className="rounded-full bg-[#eaf5ed] px-2 py-1 text-[9px] font-extrabold text-[#087a4b]">POPULAR</span>}</div>
            <p className="mt-4 font-[Manrope] text-2xl font-extrabold text-[#087a4b]">{money(bundle.price)}<span className="ml-1 text-[10px] font-semibold text-[#87948b]">/ year</span></p>
            <div className="mt-3 space-y-2 border-t border-[#e9eee9] pt-3 text-xs text-[#53645a]"><p className="flex items-center gap-2"><Building2 size={14} className="text-[#087a4b]"/>{bundle.branches} additional {bundle.branches === 1 ? 'branch' : 'branches'}</p><p className="flex items-center gap-2"><Users size={14} className="text-[#087a4b]"/>{bundle.staff} additional staff {bundle.staff === 1 ? 'seat' : 'seats'}</p></div>
            <Link href={`/dashboard/expansion/checkout?bundle=${encodeURIComponent(code)}`} className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-[#087a4b] px-3 py-3 text-xs font-bold text-white transition hover:bg-[#06663f]">Continue to checkout <ArrowRight size={14}/></Link>
          </article>)}</div>
          <p className="mt-4 rounded-xl bg-[#f7faf7] p-3 text-[11px] leading-5 text-[#718078]">Individual add-ons: ₱300 per branch/year or ₱150 per staff seat/year. Bundles offer discounted combinations. Base capacity is 3 branches and 3 team accounts.</p>
        </section>
      </div>
      <section className="mt-6 rounded-2xl border border-emerald-200 bg-emerald-50/60 p-5 sm:p-6"><div className="flex flex-wrap items-center justify-between gap-2"><div><p className="text-[10px] font-extrabold uppercase tracking-[.14em] text-emerald-700">Your purchased capacity</p><h2 className="mt-1 font-[Manrope] text-lg font-extrabold text-[#24352a]">Successfully activated add-ons</h2></div><span className="rounded-full bg-white px-3 py-1 text-[10px] font-bold text-emerald-700">{requests.filter(row => row.status === 'active').length} active purchase(s)</span></div>
        {requests.some(row => row.status === 'active') ? <div className="mt-4 grid gap-3 sm:grid-cols-2">{requests.filter(row => row.status === 'active').map(row => <article key={row.id} className="rounded-xl border border-emerald-100 bg-white p-4"><div className="flex items-start justify-between gap-2"><p className="text-sm font-extrabold text-[#26372d]">{bundles[row.bundle_code]?.label || row.bundle_code}</p><CheckCircle2 size={17} className="shrink-0 text-emerald-600"/></div><div className="mt-3 grid grid-cols-2 gap-3"><div><p className="text-[10px] text-[#87948b]">Additional branches</p><p className="mt-1 text-xl font-extrabold text-[#087a4b]">+{row.branch_quantity}</p></div><div><p className="text-[10px] text-[#87948b]">Additional staff seats</p><p className="mt-1 text-xl font-extrabold text-[#087a4b]">+{row.staff_quantity}</p></div></div><p className="mt-3 text-[10px] text-[#87948b]">Activated {row.starts_at ? new Date(row.starts_at).toLocaleDateString('en-PH') : new Date(row.created_at).toLocaleDateString('en-PH')} · {money(Number(row.amount_php))}</p>{row.expires_at && <p className="mt-1 text-[10px] text-[#87948b]">Available until {new Date(`${row.expires_at}T00:00:00`).toLocaleDateString('en-PH')}</p>}</article>)}</div> : <p className="mt-3 text-xs leading-5 text-[#718078]">You have not activated any add-ons yet. Once your payment is approved, your additional branch and staff capacity will appear here.</p>}</section>
      <section className="mt-8 rounded-2xl border border-[#e2e9e3] bg-white p-5 sm:p-6"><div className="flex items-center gap-2"><Clock3 size={17} className="text-[#087a4b]"/><h2 className="font-[Manrope] text-base font-extrabold text-[#24352a]">Your expansion purchases</h2></div>{requests.length ? <div className="mt-4 divide-y divide-[#edf1ed]">{requests.map(row => <div key={row.id} className="flex flex-wrap items-center justify-between gap-3 py-4"><div><p className="text-sm font-bold text-[#35463b]">{bundles[row.bundle_code]?.label || row.bundle_code}</p><p className="mt-1 text-[11px] text-[#87948b]">{new Date(row.created_at).toLocaleDateString('en-PH')} · {money(Number(row.amount_php))} · {row.payment_method || 'Payment method pending'}{row.payment_date ? ` · Paid ${new Date(`${row.payment_date}T00:00:00`).toLocaleDateString('en-PH')}` : ''}</p><p className="mt-1 text-[10px] text-[#9aa59e]">{row.branch_quantity} branch(es) · {row.staff_quantity} staff seat(s)</p></div><span className={`rounded-full px-3 py-1 text-[10px] font-bold capitalize ${row.status === 'active' ? 'bg-emerald-50 text-emerald-700' : row.status === 'pending' ? 'bg-amber-50 text-amber-800' : 'bg-[#f1f3f1] text-[#718078]'}`}>{row.status === 'active' ? 'Active · capacity added' : row.status === 'pending' ? 'Awaiting verification' : row.status === 'rejected' ? 'Payment rejected' : row.status}</span></div>)}</div> : <p className="mt-3 text-xs text-[#87948b]">No expansion purchases yet.</p>}</section>
      <p className="mt-5 flex items-start gap-2 text-[11px] leading-5 text-[#8a978f]"><ReceiptText size={14} className="mt-0.5 shrink-0"/>Add-on purchases do not renew or extend your main subscription. Approved capacity is valid until your current subscription expiry. Only active branches and active team memberships count toward your limits.</p>
    </>}
  </main>;
}

function Usage({ title, value, limit, included, additional, icon }: { title: string; value: number; limit: number; included: number; additional: number; icon: React.ReactNode }) {
  const percentage = Math.min(100, limit ? value / limit * 100 : 0);
  return <article className="rounded-2xl border border-[#e2e9e3] bg-white p-4 shadow-sm sm:p-5"><div className="flex items-center justify-between"><div className="flex items-center gap-2 text-xs font-bold text-[#53645a]">{icon}{title}</div><span className="text-xs font-extrabold text-[#26372d]">{value} / {limit}</span></div><div className="mt-3 h-2 overflow-hidden rounded-full bg-[#e8eee9]"><div className="h-full rounded-full bg-[#16804d] transition-all" style={{ width: `${percentage}%` }}/></div><p className="mt-2 text-[10px] text-[#87948b]">{Math.max(0, limit - value)} available · {included} included + {additional} purchased</p></article>;
}
