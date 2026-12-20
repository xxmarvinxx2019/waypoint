import { redirect } from "next/navigation";
import { UserRound, ShieldCheck } from "lucide-react";
import { createClient } from "@/lib/supabase/server";

export default async function ProfilePage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const fullName = user.user_metadata?.full_name || user.user_metadata?.name || "Not set";
  const initials = String(fullName).split(/\s+/).filter(Boolean).slice(0, 2).map((part: string) => part[0]).join("").toUpperCase() || "U";

  return (
    <main className="mx-auto max-w-[1100px] px-5 pb-24 pt-8 sm:px-8">
      <div className="flex items-center gap-2 text-xs font-semibold text-[#16804d]"><UserRound size={15} /><span className="eyebrow">Account</span></div>
      <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-[#17251e]">My Profile</h1>
      <p className="mt-2 max-w-2xl text-sm leading-6 text-[#718078]">View the account information associated with your Waypoint sign-in.</p>

      <section className="panel mt-7 max-w-2xl overflow-hidden">
        <div className="flex items-center gap-4 border-b border-[#edf1ed] p-6">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#e8f4eb] text-lg font-extrabold text-[#12613f]">{initials}</div>
          <div className="min-w-0"><h2 className="truncate text-base font-extrabold text-[#26372d]">{fullName}</h2><p className="mt-1 truncate text-xs text-[#87938c]">{user.email || "No email address"}</p></div>
        </div>
        <div className="grid gap-5 p-6 sm:grid-cols-2">
          <div><p className="text-[10px] font-bold uppercase tracking-wider text-[#9aa59e]">Account name</p><p className="mt-2 text-sm font-semibold text-[#405247]">{fullName}</p></div>
          <div><p className="text-[10px] font-bold uppercase tracking-wider text-[#9aa59e]">Email address</p><p className="mt-2 break-all text-sm font-semibold text-[#405247]">{user.email || "Not available"}</p></div>
          <div><p className="text-[10px] font-bold uppercase tracking-wider text-[#9aa59e]">Account created</p><p className="mt-2 text-sm font-semibold text-[#405247]">{user.created_at ? new Date(user.created_at).toLocaleDateString("en-PH", { year: "numeric", month: "long", day: "numeric" }) : "Not available"}</p></div>
          <div><p className="text-[10px] font-bold uppercase tracking-wider text-[#9aa59e]">Email verification</p><p className="mt-2 flex items-center gap-2 text-sm font-semibold text-[#405247]"><ShieldCheck size={15} className="text-[#16804d]" />{user.email_confirmed_at ? "Verified" : "Not verified"}</p></div>
        </div>
        <p className="border-t border-[#edf1ed] bg-[#fafcfa] px-6 py-4 text-[11px] leading-5 text-[#87938c]">Profile details are read from your authenticated account. Editing personal details is not available on this screen yet.</p>
      </section>
    </main>
  );
}
