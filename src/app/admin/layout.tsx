"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { CalendarDays, ChevronRight, CreditCard, LayoutDashboard, LogOut, Menu, ShieldCheck, Wallet, X, Users, Building2, ReceiptText, ClipboardList, Settings, CircleDollarSign, MonitorPlay } from "lucide-react";
import { Brand } from "@/components/brand";
import { createClient } from "@/lib/supabase/client";
import { AdminPaymentNotifications } from "@/app/admin/_components/admin-payment-notifications";
const groups = [
 { label: "Platform", items: [{ label: "Overview", href: "/admin", icon: LayoutDashboard }, { label: "Users", href: "/admin/users", icon: Users }, { label: "Businesses", href: "/admin/businesses", icon: Building2 }, { label: "Subscriptions", href: "/admin/subscriptions", icon: ReceiptText }, { label: "Verified revenue", href: "/admin/revenue", icon: CircleDollarSign }] },
 { label: "Operations", items: [
  { label: "Payment verification", href: "/admin/payments", icon: CreditCard },
  { label: "Payment methods", href: "/admin/payment-methods", icon: Wallet },
  { label: "Demo requests", href: "/admin/demo-requests", icon: CalendarDays },
  { label: "Demo accounts", href: "/admin/demo-accounts", icon: MonitorPlay },
  { label: "Plans & pricing", href: "/admin/plans", icon: Wallet },
  { label: "Expansion requests", href: "/admin/expansion", icon: Building2 },
  { label: "Audit logs", href: "/admin/audit-logs", icon: ClipboardList },
 ] },
];
export default function AdminLayout({ children }: { children: React.ReactNode }) {
 const pathname = usePathname(); const router = useRouter(); const [mobileOpen,setMobileOpen]=useState(false);
 if (pathname === "/admin/login") return <>{children}</>;
 async function signOut(){await createClient().auth.signOut();router.replace("/admin/login");router.refresh();}
 const sidebar = <>
  <div className="flex h-[76px] items-center border-b border-[#e8eee9] px-6"><Link href="/admin" aria-label="Waypoint admin home"><Brand linked={false}/></Link></div>
  <div className="flex-1 overflow-y-auto px-4 py-7">{groups.map(group=><section key={group.label} className="mb-8"><p className="mb-3 px-3 text-[10px] font-extrabold uppercase tracking-[.17em] text-[#9aa69e]">{group.label}</p><nav className="space-y-1">{group.items.map(item=>{const active=pathname===item.href||(item.href!=="/admin"&&pathname.startsWith(item.href+"/"));const Icon=item.icon;return <Link key={item.href} href={item.href} onClick={()=>setMobileOpen(false)} aria-current={active?"page":undefined} className={`group flex items-center gap-3 rounded-xl px-3.5 py-3 text-[13px] font-semibold transition ${active?"bg-[#eaf4ed] text-[#087a4b] shadow-[inset_3px_0_0_#159b61]":"text-[#66746b] hover:bg-[#f4f8f4] hover:text-[#087a4b]"}`}><Icon size={17}/><span>{item.label}</span>{active?<span className="ml-auto h-1.5 w-1.5 rounded-full bg-[#159b61]"/>:<ChevronRight size={13} className="ml-auto opacity-0 group-hover:opacity-100"/>}</Link>})}</nav></section>)}<div className="rounded-2xl bg-[#0c2b20] p-4 text-white"><div className="flex items-center gap-2 text-xs font-bold"><ShieldCheck size={15} className="text-[#c8f169]"/> Protected platform</div><p className="mt-2 text-[11px] leading-5 text-white/60">Administrative tools are available only to authorized platform administrators.</p></div></div>
  <div className="border-t border-[#e8eee9] p-4"><button onClick={signOut} className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-[13px] font-semibold text-[#66746b] hover:bg-red-50 hover:text-red-700"><LogOut size={17}/> Sign out</button></div>
 </>;
 return <div className="admin-shell min-h-screen bg-[#f3f6f3] text-[#17251e] lg:grid lg:grid-cols-[268px_minmax(0,1fr)]">
  <aside className="admin-sidebar sticky top-0 hidden h-screen flex-col border-r border-[#e3eae4] bg-white lg:flex">{sidebar}</aside>
  <div className="admin-content min-w-0"><div className="flex h-[56px] items-center border-b border-[#e3eae4] bg-white/95 px-4 backdrop-blur lg:hidden"><button onClick={()=>setMobileOpen(true)} className="mr-3 flex h-9 w-9 items-center justify-center rounded-xl border border-[#e1e9e2] text-[#52635a]" aria-label="Open admin navigation"><Menu size={18}/></button><span className="text-xs font-bold text-[#52635a]">Waypoint Platform Administration</span><div className="ml-auto"><AdminPaymentNotifications/></div></div><div className="hidden h-[64px] items-center justify-end border-b border-[#e3eae4] bg-white/90 px-6 lg:flex"><span className="mr-3 text-[11px] font-semibold text-[#849188]">Platform alerts</span><AdminPaymentNotifications/></div><main className="admin-page min-w-0">{children}</main></div>
  {mobileOpen&&<div className="fixed inset-0 z-50 lg:hidden"><button aria-label="Close navigation overlay" onClick={()=>setMobileOpen(false)} className="absolute inset-0 bg-[#10251b]/40"/><aside className="absolute inset-y-0 left-0 flex w-[min(86vw,300px)] flex-col bg-white shadow-2xl">{sidebar}<button onClick={()=>setMobileOpen(false)} className="absolute right-3 top-5 flex h-9 w-9 items-center justify-center rounded-lg border border-[#e1e9e2] bg-white" aria-label="Close navigation"><X size={17}/></button></aside></div>}
 </div>;
}
