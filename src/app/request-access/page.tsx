"use client";

import Link from "next/link";
import Script from "next/script";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock3,
  CreditCard,
  ShieldCheck,
} from "lucide-react";
import { Brand } from "@/components/brand";
import { createClient } from "@/lib/supabase/client";

type PaymentMethod = {
  id: string;
  name: string;
  provider: string;
  instructions: string | null;
  account_name: string | null;
  account_number: string | null;
  qr_storage_path: string | null;
};

type PaddleCheckoutEvent = { name?: string };

type PaddleCheckoutOptions = {
  items: Array<{ priceId: string; quantity: number }>;
  customer?: { email: string };
  customData?: Record<string, string>;
  settings?: {
    displayMode?: "overlay" | "inline";
    theme?: "light" | "dark";
    locale?: string;
    successUrl?: string;
  };
};

declare global {
  interface Window {
    Paddle?: {
      Environment: { set: (environment: "sandbox") => void };
      Initialize: (options: {
        token: string;
        eventCallback?: (event: PaddleCheckoutEvent) => void;
      }) => void;
      Checkout: { open: (options: PaddleCheckoutOptions) => void };
    };
  }
}

function PaymentQrImage({ src, name }: { src: string; name: string }) {
  return (
    <div className="mt-4 flex w-full justify-center rounded-xl border border-[#e2e9e3] bg-white p-3 sm:p-4">
      <img
        src={src}
        alt={`${name} payment QR code`}
        className="max-h-[320px] w-full max-w-[320px] rounded-lg object-contain"
      />
    </div>
  );
}

export default function RequestAccessPage() {
  const [methods, setMethods] = useState<PaymentMethod[]>([]);
  const [methodId, setMethodId] = useState("");
  const [paymentMode, setPaymentMode] = useState<"paddle" | "manual">("paddle");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [company, setCompany] = useState("");
  const [businessType, setBusinessType] = useState("");
  const [phone, setPhone] = useState("");
  const [reference, setReference] = useState("");
  const [date, setDate] = useState("");
  const [notes, setNotes] = useState("");
  const [receipt, setReceipt] = useState<File | null>(null);
  const [loading, setLoading] = useState(true);
  const [paddleLoaded, setPaddleLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);
  const [qrUrl, setQrUrl] = useState("");
  const initialized = useRef(false);

  const clientToken = process.env.NEXT_PUBLIC_PADDLE_CLIENT_TOKEN;
  const priceId = process.env.NEXT_PUBLIC_PADDLE_PRICE_ID;
  const paddleEnvironment = process.env.NEXT_PUBLIC_PADDLE_ENV === "production"
    ? "production"
    : "sandbox";

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("payment") === "processing") {
      setSuccess(true);
    }

    (async () => {
      const supabase = createClient();
      const { data } = await supabase
        .from("payment_methods")
        .select("id,name,provider,instructions,account_name,account_number,qr_storage_path")
        .eq("is_active", true)
        .order("name");
      setMethods(data ?? []);
      if (data?.[0]) setMethodId(data[0].id);
      setLoading(false);
    })();
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      setQrUrl("");
      const chosen = methods.find((method) => method.id === methodId);
      if (chosen?.qr_storage_path) {
        const { data } = await createClient()
          .storage.from("payment-qr")
          .getPublicUrl(chosen.qr_storage_path);
        if (active && data?.publicUrl) setQrUrl(data.publicUrl);
      }
    })();
    return () => {
      active = false;
    };
  }, [methodId, methods]);

  useEffect(() => {
    if (!paddleLoaded || !clientToken || !window.Paddle || initialized.current) return;

    try {
      if (paddleEnvironment === "sandbox") {
        window.Paddle.Environment.set("sandbox");
      }
      window.Paddle.Initialize({
        token: clientToken,
        eventCallback: (event) => {
          if (event.name === "checkout.completed") {
            setSuccess(true);
            window.history.replaceState({}, "", "/request-access?payment=processing");
          }
        },
      });
      initialized.current = true;
    } catch {
      setError("Paddle checkout could not initialize. Please refresh and try again.");
    }
  }, [paddleLoaded, clientToken, paddleEnvironment]);

  const chosenMethod = useMemo(
    () => methods.find((method) => method.id === methodId),
    [methods, methodId]
  );

  async function createPaddleRequest() {
    const supabase = createClient();
    const requestId = crypto.randomUUID();

    const { error: insertError } = await supabase.from("access_requests").insert({
      id: requestId,
      full_name: name.trim(),
      email: email.trim().toLowerCase(),
      phone: phone.trim() || null,
      company_name: company.trim(),
      business_type: businessType.trim() || null,
      payment_provider: "paddle",
      paddle_price_id: priceId,
      amount: 19,
      currency_code: "USD",
      status: "awaiting_payment",
      customer_notes: notes.trim() || null,
    });

    if (insertError) throw insertError;

    if (!window.Paddle) {
      throw new Error("Paddle checkout is still loading. Please wait a moment and try again.");
    }

    window.Paddle.Checkout.open({
      items: [{ priceId: priceId!, quantity: 1 }],
      customer: { email: email.trim().toLowerCase() },
      customData: { access_request_id: requestId },
      settings: {
        displayMode: "overlay",
        theme: "light",
        locale: "en",
        successUrl: `${window.location.origin}/request-access?payment=processing`,
      },
    });
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");

    try {
      if (name.trim().length < 2) throw new Error("Enter your full name.");
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
        throw new Error("Enter a valid work email.");
      }
      if (company.trim().length < 2) throw new Error("Enter your business name.");

      if (paymentMode === "paddle") {
        if (!clientToken || !priceId) {
          throw new Error("Paddle is not configured yet. Please contact Waypoint.");
        }
        if (!initialized.current || !window.Paddle) {
          throw new Error("Paddle checkout is loading. Please wait a moment and try again.");
        }
        await createPaddleRequest();
        return;
      }

      let receiptPath = "";
      if (!methodId || !receipt) {
        throw new Error("Choose a payment method and attach your payment receipt.");
      }
      if (receipt.size > 5 * 1024 * 1024) {
        throw new Error("Receipt must be 5 MB or smaller.");
      }
      if (!["image/jpeg", "image/png", "application/pdf"].includes(receipt.type)) {
        throw new Error("Upload a JPG, PNG, or PDF receipt.");
      }

      const supabase = createClient();
      const requestId = crypto.randomUUID();
      receiptPath = `public/${requestId}/${crypto.randomUUID()}-${receipt.name.replace(/[^a-zA-Z0-9._-]/g, "-")}`;

      const { error: uploadError } = await supabase.storage
        .from("payment-receipts")
        .upload(receiptPath, receipt, { contentType: receipt.type, upsert: false });
      if (uploadError) throw uploadError;

      const { error: insertError } = await supabase.from("access_requests").insert({
        id: requestId,
        full_name: name.trim(),
        email: email.trim().toLowerCase(),
        phone: phone.trim() || null,
        company_name: company.trim(),
        business_type: businessType.trim() || null,
        payment_provider: "manual",
        payment_method_id: methodId,
        amount: 990,
        currency_code: "PHP",
        transaction_reference: reference.trim(),
        payment_date: date,
        receipt_storage_path: receiptPath,
        customer_notes: notes.trim() || null,
        status: "pending",
      });
      if (insertError) {
        await supabase.storage.from("payment-receipts").remove([receiptPath]);
        throw insertError;
      }
      setSuccess(true);
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "We could not submit your request. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="min-h-screen bg-[#F7F9F6] px-4 py-8 sm:px-6">
      <Script
        src="https://cdn.paddle.com/paddle/v2/paddle.js"
        strategy="afterInteractive"
        onLoad={() => setPaddleLoaded(true)}
        onError={() => setError("Paddle checkout could not load. Please refresh the page.")}
      />

      <div className="mx-auto max-w-5xl">
        <header className="mb-8 flex items-center justify-between">
          <Link href="/"><Brand linked={false} /></Link>
          <Link href="/login" className="text-sm font-semibold text-[#087a4b]">
            Existing customer? Sign in
          </Link>
        </header>

        <div className="grid gap-7 lg:grid-cols-[.85fr_1.15fr]">
          <aside className="h-fit rounded-3xl bg-[#0c2b20] p-7 text-white sm:p-9">
            <p className="text-xs font-bold uppercase tracking-[.16em] text-[#c8f169]">
              Waypoint Business Access
            </p>
            <h1 className="mt-4 font-[Manrope] text-4xl font-extrabold tracking-[-1.8px]">
              A clearer year starts here.
            </h1>
            <div className="mt-7 flex items-end gap-2">
              <span className="font-[Manrope] text-5xl font-extrabold">$19</span>
              <span className="pb-1 text-sm text-white/60">one-time · USD</span>
            </div>
            <p className="mt-2 text-sm text-white/70">12 months of access · Manual renewal</p>
            <div className="my-7 h-px bg-white/15" />
            <ul className="space-y-4 text-sm text-white/85">
              {[
                "3 active workspace memberships, including the Owner",
                "3 active business branches",
                "Business overview and performance dashboard",
                "Sales, inventory and financial analytics",
                "Excel/CSV imports and supported integrations",
                "Reports, insights and available automations",
              ].map((item) => (
                <li key={item} className="flex gap-3">
                  <CheckCircle2 size={17} className="mt-0.5 shrink-0 text-[#c8f169]" />
                  {item}
                </li>
              ))}
            </ul>
            <p className="mt-7 text-xs leading-5 text-white/50">
              Access lasts 12 months from activation. It does not automatically renew.
              Additional capacity can be configured separately.
            </p>
          </aside>

          <section className="rounded-3xl border border-[#e2e9e3] bg-white p-6 shadow-sm sm:p-8">
            <Link href="/" className="mb-6 inline-flex items-center gap-2 text-xs font-semibold text-[#718078]">
              <ArrowLeft size={14} /> Back to Waypoint
            </Link>

            {success ? (
              <div className="py-12 text-center">
                <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-green-50 text-green-700">
                  {paymentMode === "manual" ? <Clock3 size={26} /> : <CheckCircle2 size={26} />}
                </span>
                <h2 className="mt-5 font-[Manrope] text-2xl font-extrabold">
                  {paymentMode === "manual" ? "Request submitted for review" : "Payment submitted"}
                </h2>
                <p className="mx-auto mt-3 max-w-md text-sm leading-6 text-[#718078]">
                  {paymentMode === "manual"
                    ? `Thank you, ${name}. We’ll verify your ₱990 payment and contact you at ${email}. If approved, the Waypoint team will create your account.`
                    : `Thank you, ${name}. Paddle has returned you to Waypoint. We are verifying the $19 payment securely. Your account will be prepared after the payment confirmation is received.`}
                </p>
                <p className="mx-auto mt-3 max-w-md text-xs leading-5 text-[#87948c]">
                  This page does not activate your account. You will receive account access instructions after payment verification and account provisioning.
                </p>
                <Link href="/" className="btn mt-7">Back to Waypoint <ArrowRight size={16} /></Link>
              </div>
            ) : (
              <>
                <p className="eyebrow">Early access application</p>
                <h2 className="mt-2 font-[Manrope] text-2xl font-extrabold tracking-tight">
                  Request access to Waypoint
                </h2>
                <p className="mb-6 mt-2 text-sm leading-6 text-[#718078]">
                  Enter your details, choose a payment method, and complete your access purchase.
                  The Waypoint team provisions your account after payment is confirmed.
                </p>

                <div className="mb-6 grid grid-cols-2 gap-2 rounded-xl bg-[#f3f7f3] p-1">
                  <button
                    type="button"
                    onClick={() => { setPaymentMode("paddle"); setError(""); }}
                    className={`flex items-center justify-center gap-2 rounded-lg px-3 py-3 text-sm font-bold transition ${paymentMode === "paddle" ? "bg-white text-[#087a4b] shadow-sm" : "text-[#718078]"}`}
                  >
                    <CreditCard size={16} /> Card / Paddle
                  </button>
                  <button
                    type="button"
                    onClick={() => { setPaymentMode("manual"); setError(""); }}
                    className={`rounded-lg px-3 py-3 text-sm font-bold transition ${paymentMode === "manual" ? "bg-white text-[#087a4b] shadow-sm" : "text-[#718078]"}`}
                  >
                    GCash / Bank
                  </button>
                </div>

                <form onSubmit={submit} className="space-y-5">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label className="label">Your full name</label>
                      <input className="field" required minLength={2} maxLength={120} value={name} onChange={(e) => setName(e.target.value)} placeholder="Full name" />
                    </div>
                    <div>
                      <label className="label">Work email</label>
                      <input className="field" type="email" required maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" />
                    </div>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label className="label">Business / company name</label>
                      <input className="field" required minLength={2} maxLength={160} value={company} onChange={(e) => setCompany(e.target.value)} placeholder="Your business name" />
                    </div>
                    <div>
                      <label className="label">Mobile number <span className="font-normal text-[#9aa59e]">(optional)</span></label>
                      <input className="field" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="09XX XXX XXXX" />
                    </div>
                  </div>

                  <div>
                    <label className="label">Business type <span className="font-normal text-[#9aa59e]">(optional)</span></label>
                    <input className="field" value={businessType} onChange={(e) => setBusinessType(e.target.value)} placeholder="Retail, food service, distribution…" />
                  </div>

                  {paymentMode === "manual" ? (
                    <div className="border-t border-[#e8eee9] pt-5">
                      <p className="eyebrow">Manual payment · ₱990 PHP</p>
                      {loading ? (
                        <p className="py-6 text-sm text-[#718078]">Loading payment options…</p>
                      ) : (
                        <>
                          <div className="mt-3">
                            <label className="label">Payment method</label>
                            <select className="field" required value={methodId} onChange={(e) => setMethodId(e.target.value)}>
                              <option value="">Choose a payment method</option>
                              {methods.map((method) => <option key={method.id} value={method.id}>{method.name}</option>)}
                            </select>
                          </div>
                          {chosenMethod && (
                            <div className="mt-4 rounded-2xl border border-[#dfe9e1] bg-[#f7faf7] p-4">
                              <p className="font-bold text-[#173b2b]">{chosenMethod.name}</p>
                              {chosenMethod.account_name && <p className="mt-2 text-sm text-[#52635a]">Account name: <b>{chosenMethod.account_name}</b></p>}
                              {chosenMethod.account_number && <p className="mt-1 text-sm text-[#52635a]">Account number: <b>{chosenMethod.account_number}</b></p>}
                              {chosenMethod.instructions && <p className="mt-3 whitespace-pre-line text-sm leading-6 text-[#52635a]">{chosenMethod.instructions}</p>}
                              {qrUrl && <PaymentQrImage src={qrUrl} name={chosenMethod.name} />}
                            </div>
                          )}
                          {!methods.length && <p className="mt-3 rounded-xl bg-amber-50 p-4 text-sm text-amber-800">No manual payment methods are active. Choose Paddle or contact Waypoint.</p>}
                          <div className="mt-4 grid gap-4 sm:grid-cols-2">
                            <div>
                              <label className="label">Transaction reference</label>
                              <input className="field" required minLength={4} value={reference} onChange={(e) => setReference(e.target.value)} placeholder="Reference number" />
                            </div>
                            <div>
                              <label className="label">Payment date</label>
                              <input className="field" type="date" required max={new Date().toISOString().slice(0, 10)} value={date} onChange={(e) => setDate(e.target.value)} />
                            </div>
                          </div>
                          <div className="mt-4">
                            <label className="label">Payment receipt</label>
                            <input className="field" type="file" required accept="image/png,image/jpeg,application/pdf" onChange={(e) => setReceipt(e.target.files?.[0] ?? null)} />
                            <p className="mt-1 text-xs text-[#8b9890]">JPG, PNG or PDF · Maximum 5 MB · Stored privately</p>
                          </div>
                        </>
                      )}
                    </div>
                  ) : (
                    <div className="rounded-2xl border border-[#dfe9e1] bg-[#f7faf7] p-4">
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <p className="text-sm font-bold text-[#173b2b]">Waypoint Business Access</p>
                          <p className="mt-1 text-xs text-[#718078]">One-time payment · 12 months · No automatic renewal</p>
                        </div>
                        <strong className="font-[Manrope] text-2xl text-[#087a4b]">$19</strong>
                      </div>
                      <p className="mt-3 text-xs leading-5 text-[#718078]">
                        Secure checkout is provided by Paddle. Your payment is confirmed by a server-side webhook before your request is approved.
                      </p>
                    </div>
                  )}

                  <div>
                    <label className="label">Additional notes <span className="font-normal text-[#9aa59e]">(optional)</span></label>
                    <textarea className="field min-h-20" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Anything we should know about your business?" />
                  </div>

                  {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}

                  <button
                    className="btn h-12 w-full"
                    disabled={busy || (paymentMode === "manual" && (loading || !methods.length))}
                  >
                    {busy ? "Please wait…" : paymentMode === "manual" ? "Submit payment for verification" : "Continue to secure checkout"}
                    <ArrowRight size={16} />
                  </button>

                  <p className="flex items-start gap-2 text-xs leading-5 text-[#87948c]">
                    <ShieldCheck size={15} className="mt-0.5 shrink-0" />
                    Submitting this form does not create an account or activate access. Paddle payments are verified on Waypoint's server before account provisioning.
                  </p>
                </form>
              </>
            )}
          </section>
        </div>

        <p className="mt-8 text-center text-xs text-[#9aa59e]">
          © {new Date().getFullYear()} Waypoint · Secure business access
        </p>
      </div>
    </main>
  );
}
