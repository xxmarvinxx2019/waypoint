"use client";
import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Eye, EyeOff, KeyRound, ShieldCheck } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Brand } from "@/components/brand";

export default function FirstLoginPage() {
  const router = useRouter();
  const [checking, setChecking] = useState(true);
  const [isRecovery, setIsRecovery] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      const recoveryMode = new URLSearchParams(window.location.search).get("mode") === "reset";
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!active) return;
      if (!user) { router.replace("/login"); return; }
      if (user.app_metadata?.must_change_password !== true && !recoveryMode) { router.replace("/dashboard"); return; }
      setIsRecovery(recoveryMode);
      setEmail(user.email ?? "");
      setChecking(false);
    })();
    return () => { active = false; };
  }, [router]);

  async function submit(e: FormEvent) {
    e.preventDefault(); setError("");
    if (password.length < 12) { setError("Use at least 12 characters for your new password."); return; }
    if (!/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/[0-9]/.test(password)) { setError("Include uppercase and lowercase letters and at least one number."); return; }
    if (password !== confirm) { setError("The passwords do not match."); return; }
    setBusy(true);
    try {
      const supabase = createClient();
      const { error: passwordError } = await supabase.auth.updateUser({ password });
      if (passwordError) throw passwordError;
      const response = await fetch("/api/account/complete-first-login", { method: "POST" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not complete account setup.");
      // Refresh the Supabase session so the updated must_change_password flag
      // is reflected in the access token before entering the protected dashboard.
      const { error: refreshError } = await supabase.auth.refreshSession();
      if (refreshError) throw refreshError;
      router.replace("/dashboard"); router.refresh();
    } catch (err) { setError(err instanceof Error ? err.message : "Unable to update your password."); }
    finally { setBusy(false); }
  }

  if (checking) return <main className="grid min-h-screen place-items-center bg-[#F7F9F6]"><div className="h-10 w-10 animate-spin rounded-full border-2 border-[#dce8df] border-t-[#087a4b]"/></main>;
  return <main className="grid min-h-screen bg-[#F7F9F6] lg:grid-cols-[.9fr_1.1fr]">
    <section className="hidden flex-col justify-between bg-[#064E3B] p-12 text-white lg:flex"><Brand light/><div className="max-w-lg"><p className="text-xs font-bold uppercase tracking-[.18em] text-[#A7F3D0]">Welcome to Waypoint</p><h1 className="mt-5 font-[Manrope] text-5xl font-extrabold leading-tight">One quick step before you get started.</h1><p className="mt-5 leading-7 text-white/70">Your administrator created your account. Set a private password that only you know to secure your business workspace.</p><div className="mt-8 flex items-center gap-3 rounded-xl border border-white/15 bg-white/5 p-4"><ShieldCheck className="text-[#A7F3D0]"/><span className="text-sm">{isRecovery ? "This secure password setup link can only be used once." : "Your temporary password will stop working once you set your new one."}</span></div></div><p className="text-xs text-white/45">© {new Date().getFullYear()} Waypoint</p></section>
    <section className="flex items-center justify-center px-5 py-12"><div className="w-full max-w-md"><div className="mb-10 lg:hidden"><Brand/></div><div className="mb-8"><span className="grid h-12 w-12 place-items-center rounded-2xl bg-[#e9f5ec] text-[#087a4b]"><KeyRound/></span><p className="mt-6 text-xs font-bold uppercase tracking-[.16em] text-[#087a4b]">{isRecovery ? "Secure account recovery" : "First-time sign in"}</p><h2 className="mt-2 font-[Manrope] text-3xl font-extrabold tracking-tight text-[#17251e]">Create your password</h2><p className="mt-2 text-sm leading-6 text-[#718078]">{isRecovery ? "Choose a new password using the secure link sent by your Waypoint administrator." : "Choose a new password to secure your Waypoint account."}</p></div>
      <form onSubmit={submit} className="space-y-5"><div><label className="label">Account email</label><input className="field h-12 bg-[#f1f5f1]" value={email} readOnly/></div><div><label className="label" htmlFor="new-password">New password</label><div className="relative"><input id="new-password" className="field h-12 pr-12" type={show?"text":"password"} autoComplete="new-password" required value={password} onChange={e=>setPassword(e.target.value)} placeholder="At least 12 characters"/><button type="button" onClick={()=>setShow(v=>!v)} className="absolute right-3 top-1/2 -translate-y-1/2 text-[#829087]" aria-label="Toggle password visibility">{show?<EyeOff size={17}/>:<Eye size={17}/>}</button></div><p className="mt-2 text-[11px] text-[#89968e]">At least 12 characters, with uppercase, lowercase, and a number.</p></div><div><label className="label" htmlFor="confirm-password">Confirm new password</label><input id="confirm-password" className="field h-12" type={show?"text":"password"} autoComplete="new-password" required value={confirm} onChange={e=>setConfirm(e.target.value)} placeholder="Enter your new password again"/></div>{error&&<p role="alert" className="rounded-xl border border-red-100 bg-red-50 p-3 text-sm text-red-700">{error}</p>}<button disabled={busy} className="btn h-12 w-full">{busy?"Securing your account…":<>Save password <CheckCircle2 size={17}/></>}</button></form>
    </div></section>
  </main>;
}
