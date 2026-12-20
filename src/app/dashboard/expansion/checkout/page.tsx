'use client';

import { ChangeEvent, FormEvent, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, ArrowRight, Building2, CheckCircle2, CreditCard, FileCheck2, Loader2, LockKeyhole, ReceiptText, ShieldCheck, UploadCloud, Users, Wallet } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';

type Bundle = { label: string; branches: number; staff: number; price: number };
type PaymentMethod = { id: string; name: string; provider: string; instructions: string | null; account_name: string | null; account_number: string | null; qr_storage_path: string | null };
const money = (n: number) => `₱${Number(n).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const manilaToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

export default function ExpansionCheckoutPage() {
  const [bundleCode, setBundleCode] = useState('');
  const [bundles, setBundles] = useState<Record<string, Bundle>>({});
  const [methods, setMethods] = useState<PaymentMethod[]>([]);
  const [paymentMethodId, setPaymentMethodId] = useState('');
  const [paymentReference, setPaymentReference] = useState('');
  const [paymentDate, setPaymentDate] = useState(manilaToday());
  const [receipt, setReceipt] = useState<File | null>(null);
  const [qrUrl, setQrUrl] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    const code = new URLSearchParams(window.location.search).get('bundle') || '';
    setBundleCode(code);
    void (async () => {
      setLoading(true);
      try {
        const r = await fetch('/api/workspace/expansion', { cache: 'no-store' });
        const j = await r.json();
        if (!r.ok) throw new Error(j.error || 'Unable to load checkout details.');
        if (!code || !j.bundles?.[code]) throw new Error('This add-on package is not available. Return to the expansion page and choose a package.');
        setBundles(j.bundles || {});
        setMethods(j.paymentMethods || []);
        setPaymentMethodId(j.paymentMethods?.[0]?.id || '');
      } catch (e) { setError(e instanceof Error ? e.message : 'Unable to load checkout details.'); }
      finally { setLoading(false); }
    })();
  }, []);

  const chosenBundle = bundles[bundleCode];
  const chosenMethod = useMemo(() => methods.find(method => method.id === paymentMethodId), [methods, paymentMethodId]);
  useEffect(() => {
    let live = true;
    setQrUrl('');
    if (chosenMethod?.qr_storage_path) {
      const { data } = createClient().storage.from('payment-qr').getPublicUrl(chosenMethod.qr_storage_path);
      if (live) setQrUrl(data.publicUrl || '');
    }
    return () => { live = false; };
  }, [chosenMethod?.qr_storage_path]);

  function selectReceipt(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] || null;
    setReceipt(file); setError('');
    if (file && (file.size > 5 * 1024 * 1024 || !['image/jpeg', 'image/png', 'application/pdf'].includes(file.type))) {
      setReceipt(null); event.target.value = ''; setError('Receipt must be a JPG, PNG, or PDF file up to 5 MB.');
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!chosenBundle || !paymentMethodId || !receipt) { setError('Choose a payment method and upload your payment receipt.'); return; }
    setBusy(true); setError(''); setSuccess('');
    const supabase = createClient();
    let uploadedPath = '';
    let submissionAttempted = false;
    try {
      const { data: { user }, error: userError } = await supabase.auth.getUser();
      if (userError || !user) throw new Error('Your session has expired. Please sign in again.');
      const requestId = crypto.randomUUID();
      const safeName = receipt.name.replace(/[^a-zA-Z0-9._-]/g, '-').slice(-100);
      uploadedPath = `${user.id}/${requestId}/${crypto.randomUUID()}-${safeName}`;
      const { error: uploadError } = await supabase.storage.from('payment-receipts').upload(uploadedPath, receipt, { contentType: receipt.type, upsert: false });
      if (uploadError) throw uploadError;
      submissionAttempted = true;
      const r = await fetch('/api/workspace/expansion', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ bundleCode, paymentMethodId, paymentReference, paymentDate, receiptStoragePath: uploadedPath }) });
      const j = await r.json();
      if (!r.ok) { await supabase.storage.from('payment-receipts').remove([uploadedPath]); uploadedPath = ''; throw new Error(j.error || 'Could not submit your payment.'); }
      uploadedPath = '';
      setSuccess(j.message || 'Your add-on payment was submitted for verification.');
      setPaymentReference(''); setReceipt(null);
    } catch (e) {
      if (uploadedPath && !submissionAttempted) await supabase.storage.from('payment-receipts').remove([uploadedPath]);
      setError(e instanceof Error ? e.message : 'Could not submit your payment. Please try again.');
    } finally { setBusy(false); }
  }

  if (loading) return <main className="mx-auto max-w-5xl px-4 py-12 text-sm text-[#718078]">Loading secure checkout…</main>;
  if (!chosenBundle) return <main className="mx-auto max-w-3xl px-4 py-12"><div className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">{error || 'The selected package could not be found.'}<Link className="mt-4 inline-flex items-center gap-2 font-bold text-[#087a4b]" href="/dashboard/expansion"><ArrowLeft size={15}/> Back to expansion packages</Link></div></main>;

  return <main className="mx-auto max-w-6xl px-4 py-7 sm:px-7 lg:px-8">
    <Link href="/dashboard/expansion" className="inline-flex items-center gap-2 text-xs font-semibold text-[#718078] transition hover:text-[#087a4b]"><ArrowLeft size={14}/> Back to expansion packages</Link>
    <div className="mt-5"><p className="text-[10px] font-extrabold uppercase tracking-[.16em] text-[#087a4b]">Waypoint workspace add-ons · Secure checkout</p><h1 className="mt-2 font-[Manrope] text-3xl font-extrabold tracking-tight text-[#17251e] sm:text-4xl">Complete your add-on purchase</h1><p className="mt-2 max-w-2xl text-sm leading-6 text-[#718078]">Review your selected package, pay using an approved Waypoint payment method, and submit your receipt for verification.</p></div>
    {success ? <section className="mt-8 rounded-3xl border border-emerald-200 bg-emerald-50 p-6 sm:p-9"><div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white text-emerald-600"><CheckCircle2 size={26}/></div><h2 className="mt-4 font-[Manrope] text-2xl font-extrabold text-[#173b2b]">Payment submitted successfully</h2><p className="mt-2 max-w-2xl text-sm leading-6 text-[#53645a]">{success}</p><div className="mt-5 rounded-2xl border border-emerald-100 bg-white p-4"><p className="text-xs font-bold text-[#173b2b]">{chosenBundle.label}</p><p className="mt-1 text-sm text-[#718078]">{chosenBundle.branches} additional branch(es) · {chosenBundle.staff} additional staff seat(s)</p><p className="mt-3 text-2xl font-extrabold text-[#087a4b]">{money(chosenBundle.price)}</p><span className="mt-2 inline-flex rounded-full bg-amber-50 px-3 py-1 text-[10px] font-bold text-amber-800">Awaiting admin verification</span></div><p className="mt-4 text-xs leading-5 text-[#718078]">Your extra capacity will become available after an administrator approves your payment. You can track the request and activated add-ons from your expansion page.</p><Link href="/dashboard/expansion" className="mt-6 inline-flex items-center gap-2 rounded-xl bg-[#087a4b] px-5 py-3 text-sm font-bold text-white hover:bg-[#06663f]">View my add-ons <ArrowRight size={16}/></Link></section> : <div className="mt-8 grid items-start gap-6 lg:grid-cols-[.82fr_1.18fr]">
      <aside className="rounded-3xl border border-[#e2e9e3] bg-white p-5 shadow-sm sm:p-7 lg:sticky lg:top-6"><p className="text-[10px] font-extrabold uppercase tracking-[.14em] text-[#087a4b]">Your order</p><h2 className="mt-2 font-[Manrope] text-2xl font-extrabold text-[#17251e]">{chosenBundle.label}</h2><p className="mt-2 text-sm text-[#718078]">Workspace expansion add-on</p><div className="my-5 h-px bg-[#e1e9e2]"/><div className="space-y-4 text-sm text-[#53645a]"><div className="flex items-center gap-3"><span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#edf6ef] text-[#087a4b]"><Building2 size={17}/></span><span className="flex-1">Additional branches</span><b>{chosenBundle.branches}</b></div><div className="flex items-center gap-3"><span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#edf6ef] text-[#087a4b]"><Users size={17}/></span><span className="flex-1">Additional staff seats</span><b>{chosenBundle.staff}</b></div><div className="flex justify-between gap-3 border-t border-[#edf1ed] pt-4"><span>Billing period</span><b>Until subscription expiry</b></div></div><div className="my-5 h-px bg-[#e1e9e2]"/><p className="text-xs font-semibold text-[#718078]">Total to pay</p><p className="mt-1 font-[Manrope] text-4xl font-extrabold tracking-tight text-[#087a4b]">{money(chosenBundle.price)}</p><p className="mt-1 text-[11px] text-[#87948b]">PHP · One-time add-on payment</p><div className="mt-5 rounded-xl border border-[#dfe9e1] bg-[#f7faf7] p-3 text-xs leading-5 text-[#718078]"><ShieldCheck size={15} className="mr-1 inline text-[#087a4b]"/>Additional capacity activates only after an administrator verifies your payment.</div></aside>
      <section className="rounded-3xl border border-[#e2e9e3] bg-white p-5 shadow-sm sm:p-7"><div className="flex items-center gap-2"><Wallet size={18} className="text-[#087a4b]"/><h2 className="font-[Manrope] text-xl font-extrabold text-[#17251e]">Payment details</h2></div><p className="mt-2 text-sm leading-6 text-[#718078]">Choose a payment method below. The payment instructions and QR code are managed securely by Waypoint.</p>
        {methods.length === 0 ? <div className="mt-6 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">No active payment methods are configured. Please contact Waypoint support; do not send payment to an unverified account.</div> : <form onSubmit={submit} className="mt-6 space-y-6"><div><label className="mb-2 block text-xs font-bold text-[#53645a]">1. Select payment method</label><div className="grid gap-2 sm:grid-cols-2">{methods.map(method => <button type="button" key={method.id} onClick={() => setPaymentMethodId(method.id)} className={`flex items-center gap-3 rounded-xl border p-3 text-left transition ${paymentMethodId === method.id ? 'border-[#087a4b] bg-[#f5faf5] ring-1 ring-[#087a4b]/15' : 'border-[#e2e9e3] hover:border-[#b9cbbd]'}`}><span className={`flex h-9 w-9 items-center justify-center rounded-lg ${paymentMethodId === method.id ? 'bg-[#e3f2e7] text-[#087a4b]' : 'bg-[#f2f5f2] text-[#718078]'}`}><Wallet size={17}/></span><span className="min-w-0 flex-1"><span className="block text-xs font-bold text-[#26372d]">{method.name}</span><span className="mt-0.5 block text-[10px] text-[#87948b]">{method.provider}</span></span>{paymentMethodId === method.id && <CheckCircle2 size={16} className="text-[#087a4b]"/>}</button>)}</div></div>
          {chosenMethod && <div className="rounded-2xl border border-[#dfe9e1] bg-[#f7faf7] p-4 sm:p-5"><div className="flex items-center gap-2"><CreditCard size={16} className="text-[#087a4b]"/><h3 className="text-sm font-extrabold text-[#173b2b]">{chosenMethod.name} payment details</h3></div>{chosenMethod.account_name && <p className="mt-3 text-xs text-[#52635a]">Account name: <b className="text-[#24352a]">{chosenMethod.account_name}</b></p>}{chosenMethod.account_number && <p className="mt-1 text-xs text-[#52635a]">Account number: <b className="text-[#24352a]">{chosenMethod.account_number}</b></p>}{chosenMethod.instructions && <p className="mt-3 whitespace-pre-line text-xs leading-5 text-[#52635a]">{chosenMethod.instructions}</p>}{qrUrl ? <div className="mt-4 flex flex-col items-center rounded-xl border border-[#e2e9e3] bg-white p-3"><img src={qrUrl} alt={`${chosenMethod.name} payment QR code`} className="max-h-[300px] w-full max-w-[300px] rounded-lg object-contain"/><p className="mt-2 text-[10px] text-[#87948b]">Scan this QR code using your selected payment app.</p></div> : chosenMethod.qr_storage_path ? <p className="mt-3 text-xs text-amber-800">The QR image could not be loaded. Use the account details above or contact support.</p> : <p className="mt-3 text-xs text-[#87948b]">No QR code is attached to this method. Use the account details above.</p>}</div>}
          <div className="border-t border-[#e8eee9] pt-5"><p className="text-[10px] font-extrabold uppercase tracking-[.14em] text-[#087a4b]">2. Payment confirmation</p><div className="mt-3 grid gap-4 sm:grid-cols-2"><div><label className="mb-1.5 block text-xs font-semibold text-[#53645a]">Transaction reference</label><input required minLength={4} maxLength={120} className="w-full rounded-xl border border-[#dfe8e1] bg-white px-3 py-3 text-sm outline-none transition focus:border-[#087a4b] focus:ring-2 focus:ring-[#087a4b]/10" value={paymentReference} onChange={e => setPaymentReference(e.target.value)} placeholder="Enter transaction reference"/></div><div><label className="mb-1.5 block text-xs font-semibold text-[#53645a]">Payment date</label><input required type="date" max={manilaToday()} className="w-full rounded-xl border border-[#dfe8e1] bg-white px-3 py-3 text-sm outline-none transition focus:border-[#087a4b] focus:ring-2 focus:ring-[#087a4b]/10" value={paymentDate} onChange={e => setPaymentDate(e.target.value)}/></div></div><div className="mt-4"><label className="mb-1.5 block text-xs font-semibold text-[#53645a]">3. Upload payment receipt</label><label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed border-[#cbd9ce] bg-[#fafcf9] px-4 py-6 text-center transition hover:border-[#087a4b] hover:bg-[#f5faf5]"><input type="file" className="sr-only" accept="image/png,image/jpeg,application/pdf" onChange={selectReceipt}/>{receipt ? <><FileCheck2 size={25} className="text-[#087a4b]"/><span className="mt-2 text-xs font-bold text-[#26372d]">{receipt.name}</span><span className="mt-1 text-[10px] text-[#87948b]">Click to replace file</span></> : <><UploadCloud size={26} className="text-[#087a4b]"/><span className="mt-2 text-xs font-bold text-[#26372d]">Choose receipt or screenshot</span><span className="mt-1 text-[10px] text-[#87948b]">JPG, PNG or PDF · Maximum 5 MB</span></>}</label></div></div>
          {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-xs text-red-700">{error}</p>}
          <button disabled={busy || !methods.length || !receipt} className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#087a4b] px-5 text-sm font-bold text-white transition hover:bg-[#06663f] disabled:cursor-not-allowed disabled:opacity-50">{busy ? <><Loader2 size={16} className="animate-spin"/> Submitting payment…</> : <>Submit payment for verification <ArrowRight size={16}/></>}</button>
          <p className="flex items-start gap-2 text-[11px] leading-5 text-[#87948b]"><LockKeyhole size={14} className="mt-0.5 shrink-0"/>Your receipt is stored privately and visible only to authorized administrators. Submitting this form does not activate add-on capacity.</p>
        </form>}
      </section>
    </div>}
    <p className="mt-6 flex items-start gap-2 text-[11px] leading-5 text-[#8a978f]"><ReceiptText size={14} className="mt-0.5 shrink-0"/>Add-on purchases do not renew or extend your main subscription. Approved capacity is valid until your current subscription expiry.</p>
  </main>;
}
