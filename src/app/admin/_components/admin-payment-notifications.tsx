"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Bell, CheckCheck, CheckCircle2, Clock3, CreditCard, ExternalLink, RefreshCw, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

type AdminNotification = {
  id: string;
  notification_type: string;
  title: string;
  message: string;
  related_access_request_id: string | null;
  related_expansion_addon_id: string | null;
  created_at: string;
  read_at: string | null;
};

const CHANNEL_TOPIC = "platform-admin-notifications";

export function AdminPaymentNotifications() {
  const [items, setItems] = useState<AdminNotification[]>([]);
  const [count, setCount] = useState(0);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState("");
  const [toastTitle, setToastTitle] = useState("New payment request");
  const [toastHref, setToastHref] = useState("/admin/payments");
  const [authorized, setAuthorized] = useState(false);
  const [realtimeConnected, setRealtimeConnected] = useState(false);

  const load = useCallback(async (supabase: ReturnType<typeof createClient>) => {
    const { data, error } = await supabase
      .from("platform_admin_notifications")
      .select("id,notification_type,title,message,related_access_request_id,related_expansion_addon_id,created_at,read_at")
      .is("dismissed_at", null)
      .order("created_at", { ascending: false })
      .limit(20);

    if (error) {
      console.error("Unable to load platform notifications:", error.message);
      setLoading(false);
      return;
    }

    const notifications = (data ?? []) as AdminNotification[];
    setItems(notifications);
    setCount(notifications.filter((item) => !item.read_at).length);
    setLoading(false);
  }, []);

  useEffect(() => {
    const supabase = createClient();
    let active = true;
    let channel: ReturnType<typeof supabase.channel> | null = null;

    async function connect() {
      const { data: { user } } = await supabase.auth.getUser();
      if (!active) return;
      if (!user) {
        setAuthorized(false);
        setLoading(false);
        return;
      }

      const { data: allowed, error: roleError } = await supabase.rpc("is_platform_admin");
      if (!active) return;
      if (roleError || !allowed) {
        setAuthorized(false);
        setLoading(false);
        return;
      }

      setAuthorized(true);
      await load(supabase);
      if (!active) return;

      channel = supabase
        .channel(CHANNEL_TOPIC, { config: { private: true } })
        .on("broadcast", { event: "admin_notification_created" }, (payload) => {
          if (!active) return;
          const notificationId = (payload as { payload?: { notification_id?: string } }).payload?.notification_id;
          if (notificationId) {
            void supabase.from("platform_admin_notifications")
              .select("notification_type,title,message,related_expansion_addon_id")
              .eq("id", notificationId)
              .maybeSingle()
              .then(({ data }) => {
                if (!active || !data) return;
                const isExpansion = Boolean(data.related_expansion_addon_id);
                setToastHref(isExpansion ? "/admin/expansion" : "/admin/payments");
                setToastTitle(data.title || "Admin notification");
                setToast(data.message || (data.notification_type === "payment_verified" ? "A Paddle payment was verified." : "A new customer payment requires review."));
              });
          }
          void load(supabase);
        })
        .subscribe((status) => {
          if (!active) return;
          const connected = status === "SUBSCRIBED";
          setRealtimeConnected(connected);
          // Reload after every successful (re)subscription so notifications
          // created while the browser was disconnected are not missed.
          if (connected) void load(supabase);
        });
    }

    void connect();
    return () => {
      active = false;
      setRealtimeConnected(false);
      if (channel) void supabase.removeChannel(channel);
    };
  }, [load]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(""), 6500);
    return () => window.clearTimeout(timer);
  }, [toast]);

  async function markRead(id: string) {
    const supabase = createClient();
    const { error } = await supabase
      .from("platform_admin_notifications")
      .update({ read_at: new Date().toISOString() })
      .eq("id", id)
      .is("read_at", null);
    if (error) {
      console.error("Unable to mark notification as read:", error.message);
      return;
    }
    setItems((current) => current.map((item) => item.id === id ? { ...item, read_at: new Date().toISOString() } : item));
    setCount((current) => Math.max(0, current - 1));
  }

  async function markAllRead() {
    const supabase = createClient();
    const { error } = await supabase
      .from("platform_admin_notifications")
      .update({ read_at: new Date().toISOString() })
      .is("read_at", null)
      .is("dismissed_at", null);
    if (error) {
      console.error("Unable to mark notifications as read:", error.message);
      return;
    }
    setItems((current) => current.map((item) => ({ ...item, read_at: item.read_at ?? new Date().toISOString() })));
    setCount(0);
  }

  if (!authorized && !loading) return null;

  return (
    <div className="relative flex items-center gap-2">
      {toast && (
        <div role="status" className="absolute right-0 top-12 z-[80] flex w-[min(88vw,340px)] items-start gap-3 rounded-xl border border-[#d7e8dc] bg-white p-3.5 text-left shadow-xl">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#fff3df] text-[#a66a13]"><CreditCard size={17}/></span>
          <div className="min-w-0 flex-1"><p className="text-xs font-extrabold text-[#173b2b]">{toastTitle}</p><p className="mt-1 text-[11px] leading-5 text-[#718078]">{toast}</p><Link href={toastHref} onClick={() => setToast("")} className="mt-2 inline-flex items-center gap-1 text-[11px] font-extrabold text-[#087a4b]">Review request <ExternalLink size={11}/></Link></div>
          <button aria-label="Dismiss notification" onClick={() => setToast("")} className="rounded-lg p-1 text-[#849188] hover:bg-[#f2f6f2]"><X size={14}/></button>
        </div>
      )}
      <button type="button" onClick={() => setOpen((value) => !value)} aria-label={`Admin notifications${count ? `, ${count} unread` : ""}`} aria-expanded={open} className="relative flex h-10 w-10 items-center justify-center rounded-xl border border-[#e1e9e2] bg-white text-[#52635a] transition hover:border-[#bdd9c4] hover:text-[#087a4b]">
        <Bell size={17}/>
        {count > 0 && <span className="absolute -right-1 -top-1 flex h-[19px] min-w-[19px] items-center justify-center rounded-full border-2 border-white bg-[#d94b43] px-1 text-[9px] font-extrabold text-white">{count > 99 ? "99+" : count}</span>}
        <span className={`absolute bottom-0.5 right-0.5 h-2 w-2 rounded-full border border-white ${realtimeConnected ? "bg-[#16a36a]" : "bg-[#d6a23a]"}`} title={realtimeConnected ? "Live connection active" : "Connecting to live notifications"}/>
      </button>
      {open && <>
        <button aria-label="Close notifications" className="fixed inset-0 z-[69] cursor-default" onClick={() => setOpen(false)}/>
        <section className="absolute right-0 top-12 z-[70] w-[min(92vw,390px)] overflow-hidden rounded-2xl border border-[#e1e9e2] bg-white shadow-[0_18px_55px_rgba(15,40,25,.18)]">
          <div className="flex items-center justify-between border-b border-[#edf1ed] px-4 py-4">
            <div><h2 className="text-sm font-extrabold text-[#17251e]">Admin notifications</h2><p className="mt-1 text-[10px] text-[#89968e]">{realtimeConnected ? "Live updates connected" : "Reconnecting to live updates…"}</p></div>
            <div className="flex items-center gap-1">
              {count > 0 && <button onClick={() => void markAllRead()} aria-label="Mark all notifications as read" title="Mark all as read" className="rounded-lg p-2 text-[#718078] hover:bg-[#f3f7f3]"><CheckCheck size={15}/></button>}
              <button onClick={() => void load(createClient())} aria-label="Refresh notifications" className="rounded-lg p-2 text-[#718078] hover:bg-[#f3f7f3]"><RefreshCw size={14}/></button>
            </div>
          </div>
          {loading ? <div className="p-6 text-center text-xs text-[#87948c]">Loading notifications…</div> : items.length === 0 ? <div className="px-5 py-9 text-center"><CheckCircle2 size={25} className="mx-auto text-[#16804d]"/><p className="mt-3 text-xs font-bold text-[#34483c]">You're all caught up</p><p className="mt-1 text-[11px] text-[#89968e]">There are no new admin notifications.</p></div> : <div className="max-h-[390px] overflow-y-auto divide-y divide-[#edf1ed]">{items.map((item) => <Link key={item.id} href={item.related_expansion_addon_id ? "/admin/expansion" : item.related_access_request_id ? "/admin/payments" : "/admin"} onClick={() => { void markRead(item.id); setOpen(false); }} className={`flex gap-3 px-4 py-3.5 transition hover:bg-[#f8fbf8] ${item.read_at ? "bg-white" : "bg-[#f7fbf7]"}`}>
            <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#fff4e5] text-[#a66a13]"><CreditCard size={16}/></span>
            <span className="min-w-0 flex-1"><span className="flex items-start justify-between gap-2"><strong className="text-xs text-[#25392d]">{item.title}</strong>{!item.read_at && <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-[#0e9b60]"/>}</span><span className="mt-1 block text-[11px] leading-5 text-[#718078]">{item.message}</span><span className="mt-1.5 inline-flex items-center gap-1 text-[10px] text-[#9aa59e]"><Clock3 size={10}/>{new Date(item.created_at).toLocaleString("en-PH", { dateStyle: "medium", timeStyle: "short" })}</span></span>
          </Link>)}</div>}
          <div className="border-t border-[#edf1ed] bg-[#fbfcfb] px-4 py-3"><Link href="/admin/expansion" onClick={() => setOpen(false)} className="flex items-center justify-center gap-2 text-[11px] font-extrabold text-[#087a4b]">Open payment & expansion verification <ExternalLink size={12}/></Link></div>
        </section>
      </>}
    </div>
  );
}
