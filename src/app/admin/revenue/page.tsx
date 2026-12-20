"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ArrowDownLeft, ArrowUpRight, ChevronLeft, ChevronRight, CircleDollarSign, Download, RefreshCw, Search, ShieldCheck } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

type RevenueRow = {
  id: string;
  source_type: "access_request" | "payment_submission" | "refund_adjustment";
  source_id: string;
  entry_type: "payment" | "refund";
  customer_name: string | null;
  customer_email: string | null;
  business_name: string | null;
  amount: number;
  currency_code: string;
  payment_reference: string | null;
  payment_date: string | null;
  verified_at: string;
  verified_by: string | null;
};

const PAGE_SIZE = 25;
const money = (value: number) => new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP", maximumFractionDigits: 2 }).format(value);

export default function RevenueLedgerPage() {
  const [rows, setRows] = useState<RevenueRow[]>([]);
  const [total, setTotal] = useState(0);
  const [ledgerTotal, setLedgerTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async (nextPage = page, term = search) => {
    setRefreshing(true);
    setError("");
    const supabase = createClient();
    const { data: authData } = await supabase.auth.getUser();
    if (!authData.user) {
      setError("Sign in with a platform administrator account to view revenue.");
      setRows([]);
      setLoading(false);
      setRefreshing(false);
      return;
    }
    const { data: allowed, error: roleError } = await supabase.rpc("is_platform_admin");
    if (roleError || !allowed) {
      setError("You do not have platform administrator access.");
      setRows([]);
      setLoading(false);
      setRefreshing(false);
      return;
    }

    const from = nextPage * PAGE_SIZE;
    let query = supabase.from("verified_revenue_ledger").select("*", { count: "exact" }).order("verified_at", { ascending: false }).range(from, from + PAGE_SIZE - 1);
    const trimmed = term.trim().replace(/[,%()]/g, " ");
    if (trimmed) query = query.or(`customer_name.ilike.%${trimmed}%,customer_email.ilike.%${trimmed}%,business_name.ilike.%${trimmed}%,payment_reference.ilike.%${trimmed}%`);
    const { data, count, error: queryError } = await query;
    if (queryError) {
      setError(queryError.message);
    } else {
      setRows((data ?? []) as RevenueRow[]);
      setTotal(count ?? 0);
    }

    const { data: totalValue, error: totalError } = await supabase.rpc("admin_get_verified_revenue_total");
    if (!totalError) setLedgerTotal(Number(totalValue ?? 0));
    setLoading(false);
    setRefreshing(false);
  }, [page, search]);

  useEffect(() => { void load(0, ""); }, [load]);

  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const visibleRows = rows;
  const exportCsv = () => {
    const header = ["Verified at", "Customer", "Email", "Business", "Source", "Entry type", "Amount", "Currency", "Payment reference", "Payment date"];
    const csvRows = visibleRows.map(r => [r.verified_at, r.customer_name ?? "", r.customer_email ?? "", r.business_name ?? "", r.source_type, r.entry_type, r.amount, r.currency_code, r.payment_reference ?? "", r.payment_date ?? ""]);
    const csv = [header, ...csvRows].map(line => line.map(value => `"${String(value).replaceAll('"', '""')}"`).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `waypoint-verified-revenue-page-${page + 1}.csv`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  return <section className="mx-auto min-h-screen max-w-[1600px] px-4 pb-10 pt-7 text-[#17251e] sm:px-7 lg:px-10 lg:pt-9 xl:px-12">
    <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
      <div>
        <p className="mb-2 inline-flex items-center gap-2 rounded-full bg-[#e6f2e9] px-3 py-1.5 text-[10px] font-extrabold uppercase tracking-[.14em] text-[#087a4b]"><ShieldCheck size={12}/> Finance controls</p>
        <h1 className="font-[Manrope] text-[32px] font-extrabold tracking-[-1.2px] sm:text-[38px]">Verified revenue</h1>
        <p className="mt-2 text-sm text-[#718078]">A single transaction ledger of payments verified by your platform administrators.</p>
      </div>
      <div className="flex gap-2">
        <button onClick={() => void load(page, search)} disabled={refreshing} className="btn-secondary"><RefreshCw size={14} className={refreshing ? "animate-spin" : ""}/> Refresh</button>
        <button onClick={exportCsv} disabled={!rows.length} className="btn-secondary"><Download size={14}/> Export page</button>
      </div>
    </div>

    {error && <div role="alert" className="mb-5 rounded-xl border border-red-100 bg-red-50 p-4 text-sm text-red-700">{error}</div>}

    <div className="mb-6 grid gap-3 sm:grid-cols-3">
      <article className="rounded-2xl border border-[#dce8df] bg-white p-5 shadow-sm sm:col-span-2">
        <div className="flex items-center gap-2 text-xs font-semibold text-[#718078]"><CircleDollarSign size={16} className="text-[#087a4b]"/> Verified cash receipts</div>
        <p className="mt-3 font-[Manrope] text-3xl font-extrabold tracking-tight text-[#087a4b]">{money(ledgerTotal)}</p>
        <p className="mt-1 text-[11px] text-[#91a097]">Net total of ledger entries, including any recorded refunds.</p>
      </article>
      <article className="rounded-2xl border border-[#dce8df] bg-white p-5 shadow-sm">
        <p className="text-xs font-semibold text-[#718078]">Verified transactions</p>
        <p className="mt-3 font-[Manrope] text-3xl font-extrabold">{total.toLocaleString("en-PH")}</p>
        <p className="mt-1 text-[11px] text-[#91a097]">Matching current page filters</p>
      </article>
    </div>

    <div className="overflow-hidden rounded-2xl border border-[#e1e9e2] bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#edf1ed] p-4 sm:px-5">
        <div><h2 className="font-[Manrope] text-sm font-extrabold">Transaction history</h2><p className="mt-1 text-[11px] text-[#91a097]">Payments are added once when approved, not when an account is provisioned.</p></div>
        <div className="relative w-full sm:w-80"><Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#9aa69e]"/><input className="field !pl-9" value={search} onChange={e => { setSearch(e.target.value); setPage(0); }} onKeyDown={e => { if (e.key === "Enter") void load(0, search); }} placeholder="Search customer, business, reference"/></div>
      </div>
      {loading ? <div className="space-y-3 p-5">{[1,2,3,4].map(n => <div key={n} className="admin-loading-skeleton h-12 rounded-lg"/> )}</div> :
      !rows.length ? <div className="px-5 py-14 text-center"><CircleDollarSign size={28} className="mx-auto text-[#a5b1a8]"/><p className="mt-3 text-sm font-bold">No verified revenue entries</p><p className="mt-1 text-xs text-[#91a097]">Approved payments will appear here automatically.</p></div> :
      <div className="overflow-x-auto"><table className="w-full min-w-[900px] text-left text-xs">
        <thead className="bg-[#f8faf8] text-[10px] uppercase tracking-wide text-[#829087]"><tr><th className="px-5 py-3">Customer / business</th><th className="px-4 py-3">Payment source</th><th className="px-4 py-3">Reference</th><th className="px-4 py-3">Verified</th><th className="px-5 py-3 text-right">Amount</th></tr></thead>
        <tbody className="divide-y divide-[#edf1ed]">{rows.map(row => <tr key={row.id} className="hover:bg-[#fbfdfb]">
          <td className="px-5 py-4"><p className="font-bold text-[#25372d]">{row.customer_name || row.business_name || "Customer"}</p><p className="mt-1 text-[10px] text-[#91a097]">{row.customer_email || "Email unavailable"}{row.business_name && row.customer_name ? ` · ${row.business_name}` : ""}</p></td>
          <td className="px-4 py-4"><span className="rounded-full bg-[#eef5ef] px-2.5 py-1 text-[10px] font-bold capitalize text-[#087a4b]">{row.source_type.replaceAll("_", " ")}</span><p className="mt-1 text-[10px] text-[#91a097] capitalize">{row.entry_type}</p></td>
          <td className="px-4 py-4 font-mono text-[11px] text-[#52635a]">{row.payment_reference || "—"}</td>
          <td className="px-4 py-4"><p>{new Date(row.verified_at).toLocaleString("en-PH")}</p><p className="mt-1 text-[10px] text-[#91a097]">Payment date: {row.payment_date || "—"}</p></td>
          <td className="px-5 py-4 text-right font-[Manrope] text-sm font-extrabold"><span className={row.entry_type === "refund" ? "text-red-700" : "text-[#087a4b]"}>{row.entry_type === "refund" ? "−" : "+"}{money(Number(row.amount))}</span></td>
        </tr>)}</tbody>
      </table></div>}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#edf1ed] px-5 py-4">
        <p className="text-[11px] text-[#87948c]">Showing {total ? page * PAGE_SIZE + 1 : 0}–{Math.min((page + 1) * PAGE_SIZE, total)} of {total.toLocaleString("en-PH")} transactions</p>
        <div className="flex items-center gap-2"><button onClick={() => { const next = Math.max(0, page - 1); setPage(next); void load(next, search); }} disabled={page === 0 || refreshing} className="btn-secondary !px-3 !py-2"><ChevronLeft size={14}/> Previous</button><span className="px-2 text-[11px] font-semibold text-[#718078]">Page {page + 1} of {pageCount}</span><button onClick={() => { const next = Math.min(pageCount - 1, page + 1); setPage(next); void load(next, search); }} disabled={page >= pageCount - 1 || refreshing} className="btn-secondary !px-3 !py-2">Next <ChevronRight size={14}/></button></div>
      </div>
    </div>
  </section>;
}
