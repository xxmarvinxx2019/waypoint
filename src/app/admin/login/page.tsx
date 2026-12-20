"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowRight, Eye, EyeOff, LockKeyhole, ShieldCheck } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Brand } from "@/components/brand";

export default function PlatformAdminLoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError("");
    const supabase = createClient();
    try {
      const { error: signInError } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (signInError) throw signInError;
      const { data: allowed, error: roleError } = await supabase.rpc("is_platform_admin");
      if (roleError) throw new Error("Unable to verify administrator permissions. Please try again.");
      if (!allowed) {
        await supabase.auth.signOut();
        throw new Error("This account is not assigned the platform_admin role. Contact the platform owner.");
      }
      router.replace("/admin"); router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to sign in.");
    } finally { setBusy(false); }
  }

  return <main className="min-h-screen bg-[#F7F9F6] lg:grid lg:grid-cols-[1fr_1fr]">
    <section className="relative hidden min-h-screen overflow-hidden bg-[#0c2b20] px-12 py-12 text-white lg:flex lg:flex-col xl:px-20">
      <div className="absolute -right-28 -top-28 h-[480px] w-[480px] rounded-full border border-white/10"/><div className="absolute -bottom-40 -left-28 h-[500px] w-[500px] rounded-full bg-[#064E3B]"/>
      <div className="relative z-10"><Brand light/></div>
      <div className="relative z-10 my-auto max-w-xl"><span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-2 text-xs font-semibold text-[#A7F3D0]"><ShieldCheck size={14}/> Platform administration</span><h1 className="mt-7 font-[Manrope] text-5xl font-extrabold leading-[1.1] tracking-[-2px]">Run Waypoint.<br/><span className="text-[#A7F3D0]">Keep everything moving.</span></h1><p className="mt-6 max-w-md text-sm leading-7 text-white/65">Manage businesses, customer access, subscriptions, payments, and the health of your platform from one secure control center.</p></div>
      <p className="relative z-10 text-xs text-white/40">Restricted access · Authorized platform administrators only</p>
    </section>
    <section className="flex min-h-screen items-center justify-center px-5 py-12 sm:px-8"><div className="w-full max-w-[420px]">
      <div className="mb-10 flex justify-center lg:hidden"><Brand/></div>
      <Link href="/" className="mb-8 inline-flex text-xs font-semibold text-[#718078] hover:text-[#087a4b]">← Back to Waypoint</Link>
      <div className="mb-8"><p className="eyebrow">Secure administrator access</p><h2 className="mt-3 font-[Manrope] text-[30px] font-extrabold tracking-[-1.2px] text-[#17251e]">Platform admin login</h2><p className="mt-2 text-sm leading-6 text-[#718078]">Sign in with the administrator account assigned to you. Customer accounts cannot access this area.</p></div>
      <form onSubmit={submit} className="space-y-5"><div><label className="label" htmlFor="admin-email">Administrator email</label><input id="admin-email" className="field h-12" type="email" autoComplete="username" required value={email} onChange={e=>setEmail(e.target.value)} placeholder="admin@yourcompany.com"/></div><div><div className="mb-2 flex items-center justify-between"><label className="label !mb-0" htmlFor="admin-password">Password</label><span className="text-[11px] text-[#9aa59e]">Assigned account only</span></div><div className="relative"><input id="admin-password" className="field h-12 pr-12" type={show?"text":"password"} autoComplete="current-password" required value={password} onChange={e=>setPassword(e.target.value)} placeholder="Enter your password"/><button type="button" onClick={()=>setShow(!show)} aria-label={show?"Hide password":"Show password"} className="absolute right-3 top-1/2 -translate-y-1/2 text-[#89968e]">{show?<EyeOff size={17}/>:<Eye size={17}/>}</button></div></div>
        {error&&<p role="alert" className="rounded-lg border border-red-100 bg-red-50 p-3 text-sm leading-5 text-red-700">{error}</p>}
        <button className="btn h-12 w-full" disabled={busy}>{busy?"Verifying access…":"Sign in to admin"}<ArrowRight size={16}/></button>
      </form>
      <div className="mt-6 flex items-center justify-center gap-2 text-[11px] text-[#8a978f]"><LockKeyhole size={13}/> Role-verified · Protected by Supabase Auth</div>
      <p className="mt-8 text-center text-[11px] leading-5 text-[#9aa59e]">Administrator access is assigned manually by the platform owner. There is no public admin registration.</p>
    </div></section>
  </main>;
}
