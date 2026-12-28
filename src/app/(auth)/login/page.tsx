"use client";
import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, BarChart3, Eye, EyeOff, LoaderCircle, LockKeyhole, ShieldCheck, Workflow } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Brand } from "@/components/brand";
export default function LoginPage(){
  const [email,setEmail]=useState(""); const [password,setPassword]=useState(""); const [error,setError]=useState(""); const [busy,setBusy]=useState(false); const [showPassword,setShowPassword]=useState(false); const router=useRouter();
  async function submit(e:React.FormEvent){
    e.preventDefault();
    if(busy)return;
    setBusy(true);
    setError("");
    try{
      const supabase=createClient();
      const {data,error}=await supabase.auth.signInWithPassword({email,password});
      if(error)throw error;
      const user=data.user;
      if(user?.app_metadata?.must_change_password===true){
        router.replace("/first-login");
        router.refresh();
        return;
      }
      const {data:isAdmin}=await supabase.rpc("is_platform_admin");
      router.replace(isAdmin?"/admin":"/dashboard");
      router.refresh();
      // Keep the form locked while Next.js completes the destination navigation.
    }catch(err){
      setError(err instanceof Error?err.message:"Unable to sign in.");
      setBusy(false);
    }
  }
  return <main className="min-h-screen bg-[#F7F9F6] lg:grid lg:grid-cols-[1.02fr_.98fr]">
    {busy&&<div className="fixed inset-0 z-[100] flex items-center justify-center bg-[#f7f9f6]/90 px-5 backdrop-blur-sm" role="status" aria-live="polite"><div className="w-full max-w-sm rounded-2xl border border-[#e3ebe4] bg-white p-7 text-center shadow-xl"><span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#e8f4eb] text-[#16804d]"><LoaderCircle className="animate-spin" size={24}/></span><h2 className="mt-4 text-base font-extrabold text-[#17251e]">Preparing your workspace</h2><p className="mt-2 text-sm leading-6 text-[#718078]">Your sign-in is successful. We’re securely loading your account and workspace. Please keep this page open.</p></div></div>}
    <section className="relative hidden min-h-screen overflow-hidden bg-[#064E3B] px-12 py-12 text-white lg:flex lg:flex-col xl:px-20">
      <div className="absolute -right-32 -top-32 h-[520px] w-[520px] rounded-full border border-white/10"/><div className="absolute -right-8 top-16 h-[370px] w-[370px] rounded-full border border-white/10"/><div className="absolute -bottom-40 -left-32 h-[470px] w-[470px] rounded-full bg-[#0b6347] opacity-60"/>
      <div className="relative z-10"><Brand light/></div>
      <div className="relative z-10 my-auto max-w-xl py-16"><p className="eyebrow !text-[#A7F3D0]">Business clarity, built into your day</p><h1 className="mt-5 text-5xl font-extrabold leading-[1.12] tracking-[-2.5px] xl:text-[58px]">Understand your business.<br/><span className="text-[#A7F3D0]">Move it forward.</span></h1><p className="mt-6 max-w-lg text-[15px] leading-7 text-white/75">Bring your data, operations, and insights together in one practical workspace — so you can make better decisions with confidence.</p>
        <div className="mt-10 grid gap-5 sm:grid-cols-3"><Benefit icon={<BarChart3 size={18}/>} title="See clearly" text="Understand performance"/><Benefit icon={<Workflow size={18}/>} title="Work smarter" text="Automate routine work"/><Benefit icon={<ShieldCheck size={18}/>} title="Stay in control" text="Approve important actions"/></div>
      </div>
      <p className="relative z-10 text-xs text-white/45">© {new Date().getFullYear()} Waypoint. Understand your business. Move it forward.</p>
    </section>
    <section className="flex min-h-screen items-center justify-center px-5 py-12 sm:px-8"><div className="w-full max-w-[420px]"><div className="mb-10 flex justify-center lg:hidden"><Brand/></div><div className="mb-8"><p className="eyebrow">Your workspace awaits</p><h2 className="mt-3 text-[30px] font-extrabold tracking-[-1.2px] text-[#17251e]">Welcome back</h2><p className="mt-2 text-sm text-[#718078]">Sign in to continue to your Waypoint workspace.</p></div>
      <form onSubmit={submit} className="space-y-5"><div><label className="label" htmlFor="email">Work email</label><input id="email" disabled={busy} className="field h-12 disabled:cursor-wait disabled:bg-[#f5f7f5] disabled:opacity-70" type="email" autoComplete="email" required value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@company.com"/></div><div><div className="mb-2 flex items-center justify-between"><label className="label !mb-0" htmlFor="password">Password</label><span className="text-[11px] text-[#9aa59e]">Use your registered email</span></div><div className="relative"><input id="password" disabled={busy} className="field h-12 pr-12 disabled:cursor-wait disabled:bg-[#f5f7f5] disabled:opacity-70" type={showPassword?"text":"password"} autoComplete="current-password" required value={password} onChange={e=>setPassword(e.target.value)} placeholder="Enter your password"/><button type="button" disabled={busy} onClick={()=>setShowPassword(!showPassword)} aria-label={showPassword?"Hide password":"Show password"} className="absolute right-3 top-1/2 -translate-y-1/2 text-[#89968e]">{showPassword?<EyeOff size={17}/>:<Eye size={17}/>}</button></div></div>
      {error&&<p role="alert" className="rounded-lg border border-red-100 bg-red-50 p-3 text-sm text-red-700">{error}</p>}<button type="submit" className="btn h-12 w-full disabled:cursor-wait disabled:opacity-70" disabled={busy} aria-busy={busy}>{busy?<><LoaderCircle className="animate-spin" size={17}/> Connecting securely…</>:<>Sign in to Waypoint<ArrowRight size={16}/></>}</button>{busy&&<p role="status" aria-live="polite" className="-mt-2 text-center text-xs text-[#718078]">Verifying your account and preparing your workspace. Please wait.</p>}</form>
      <div className="mt-6 flex items-center justify-center gap-2 text-[11px] text-[#8a978f]"><LockKeyhole size={13}/> Secure sign-in · Your business data stays private</div><p className="mt-8 text-center text-sm text-[#718078]">Waiting for access? <Link className="font-bold text-[#16804d] hover:underline" href="/request-access">Request access</Link></p><p className="mt-3 text-center text-[11px] text-[#9aa59e]">Platform operator? <Link className="font-semibold text-[#718078] hover:text-[#087a4b]" href="/admin/login">Admin sign in</Link></p><p className="mt-12 text-center text-[10px] text-[#a0aaa3] lg:hidden">© {new Date().getFullYear()} Waypoint</p>
    </div></section>
  </main>
}
function Benefit({icon,title,text}:{icon:React.ReactNode;title:string;text:string}){return <div className="rounded-xl border border-white/10 bg-white/[.06] p-4"><span className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/10 text-[#A7F3D0]">{icon}</span><p className="mt-3 text-xs font-bold">{title}</p><p className="mt-1 text-[10px] text-white/55">{text}</p></div>}
