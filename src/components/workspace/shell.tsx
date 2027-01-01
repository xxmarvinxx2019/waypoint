"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Brand } from "@/components/brand";
import { NotificationBell } from "@/components/workspace/notification-bell";
import {
  ShieldCheck,
  LayoutDashboard,
  Sparkles,
  ChartNoAxesCombined,
  Boxes,
  Wallet,
  Users,
  FileBarChart2,
  Workflow,
  PlugZap,
  Bell,
  Settings2,
  UserRound,
  Upload,
  LogOut,
  ChevronDown,
  Menu,
  X,
  PencilLine,
  ShoppingCart,
  PackagePlus,
  ReceiptText,
  Truck,
  History,
  RefreshCw,
  PanelLeftClose,
  PanelLeftOpen,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";

const groups = [
  {
    label: "Workspace",
    items: [
      ["Overview", "/dashboard", LayoutDashboard],
      ["Business intelligence", "/dashboard/intelligence", ChartNoAxesCombined],
      ["Sales & checkout", "/dashboard/sales", ShoppingCart],
      ["Returns & refunds", "/dashboard/sales-adjustments", ReceiptText],
      ["Inventory & products", "/dashboard/inventory", Boxes],
      ["Expenses & finance", "/dashboard/finance", Wallet],
      ["Customers", "/dashboard/customers", Users],
      ["Suppliers", "/dashboard/suppliers", Truck],
      ["Purchasing & receiving", "/dashboard/purchasing", PackagePlus],
      ["AI business assistant", "/dashboard/assistant", Sparkles],
      ["Automations", "/dashboard/automations", Workflow],
      ["Reports", "/dashboard/reports", FileBarChart2],
    ],
  },
  {
    label: "Data management",
    items: [
      ["Import data", "/dashboard/import", Upload],
      ["Import history", "/dashboard/import-history", History],
      ["Data sources", "/dashboard/data-sources", PlugZap],
      ["Synchronization", "/dashboard/synchronization", RefreshCw],
    ],
  },
  {
    label: "Administration",
    items: [
      ["Enter data manually", "/dashboard/enter-data", PencilLine],
      ["Team & branches", "/dashboard/team", Users],
      ["Business expansion", "/dashboard/expansion", Sparkles],
      ["Roles & permissions", "/dashboard/roles", ShieldCheck],
    ],
  },
] as const;

const mobileItems = [
  ["Overview", "/dashboard", LayoutDashboard],
  ["Sales", "/dashboard/sales", ChartNoAxesCombined],
  ["Inventory", "/dashboard/inventory", Boxes],
  ["Import", "/dashboard/import", Upload],
  ["More", "/dashboard/profile", UserRound],
] as const;

type WorkspaceShellProps = {
  businessName: string;
  businessId: string;
  userId: string;
  industry: string | null;
  firstName: string;
  roleKey: string;
  permissions: string[];
  branches: {id:string;name:string;code:string}[];
  activeBranchId: string;
  children: React.ReactNode;
};

export function WorkspaceShell({
  businessName,
  businessId,
  userId,
  industry,
  firstName,
  roleKey,
  permissions,
  branches,
  activeBranchId,
  children,
}: WorkspaceShellProps) {
  const path = usePathname();
  const router = useRouter();
  const [branchSaving, setBranchSaving] = useState(false);
  const [branchError, setBranchError] = useState("");
  const [branchNotice, setBranchNotice] = useState("");
  const [pendingBranchId, setPendingBranchId] = useState<string | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const isSidebarCollapsed = sidebarCollapsed && !mobileOpen;
  const profileMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setSidebarCollapsed(window.localStorage.getItem("waypoint_sidebar_collapsed") === "true");
  }, []);

  useEffect(() => {
    window.localStorage.setItem("waypoint_sidebar_collapsed", String(sidebarCollapsed));
  }, [sidebarCollapsed]);

  useEffect(() => {
    if (!profileOpen) return;
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (!profileMenuRef.current?.contains(event.target as Node)) {
        setProfileOpen(false);
      }
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setProfileOpen(false);
    };
    document.addEventListener("pointerdown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [profileOpen]);

  useEffect(() => {
    setProfileOpen(false);
  }, [path]);

  useEffect(() => {
    if (pendingBranchId !== null && activeBranchId === pendingBranchId) {
      setBranchSaving(false);
      setPendingBranchId(null);
    }
  }, [activeBranchId, pendingBranchId]);

  useEffect(() => {
    if (!branchNotice) return;
    const timer = window.setTimeout(() => setBranchNotice(""), 4200);
    return () => window.clearTimeout(timer);
  }, [branchNotice]);

  const allowed = (href: string) => {
    if (href === "/dashboard/roles") return roleKey === "owner";
    if (roleKey === "owner") return true;

    const key = href === "/dashboard"
      ? "dashboard.view"
      : href.includes("/intelligence")
        ? "reports.view"
      : href.includes("/sales")
        ? "sales.view"
        : href.includes("/inventory")
          ? "inventory.view"
          : href.includes("/purchasing")
            ? "purchasing.view"
            : href.includes("/suppliers")
              ? "suppliers.view"
              : href.includes("/finance")
                ? "finance.view"
                : href.includes("/import") || href.includes("/data-sources") || href.includes("/synchronization")
                  ? "integrations.view"
                  : href.includes("/team")
                    ? "team.view"
                    : href.includes("/reports")
                      ? "reports.view"
                      : href.includes("/customers")
                        ? "customers.view"
                        : href.includes("/assistant") || href.includes("/automations")
                          ? "automations.view"
                          : href.includes("/sales-adjustments")
                            ? "sales.view"
                            : null;

    if (!key) return false;
    const aliases: Record<string, string[]> = {
      "sales.view": ["sales.manage", "sales.create"],
      "inventory.view": ["inventory.manage", "products.view", "products.manage"],
      "finance.view": ["finance.manage", "expenses.view", "expenses.manage"],
      "customers.view": ["customers.manage", "sales.manage"],
      "integrations.view": ["integrations.manage", "imports.manage"],
      "team.view": ["team.manage", "workspace.manage"],
      "purchasing.view": ["purchasing.manage", "purchasing.receive", "purchasing.approve"],
      "suppliers.view": ["suppliers.manage"],
      "automations.view": ["reports.view"],
    };
    return [key, ...(aliases[key] || [])].some(permission => permissions.includes(permission) || permissions.includes("*"));
  };

  const sidebar = (
    <>
      <div className={`flex items-center ${isSidebarCollapsed ? "flex-col justify-center gap-2 px-0" : "justify-between px-3"}`}>
        <Brand compact={isSidebarCollapsed} />
        <button type="button" onClick={() => setSidebarCollapsed(v => !v)} aria-label={isSidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"} title={isSidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"} className="hidden h-10 w-10 items-center justify-center rounded-xl border border-[#e7eee8] bg-white text-[#718078] shadow-sm transition hover:border-[#c9ddce] hover:bg-[#f1f7f2] hover:text-[#087a4b] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#16845b]/15 lg:inline-flex">
          {isSidebarCollapsed ? <PanelLeftOpen size={17}/> : <PanelLeftClose size={17}/>}
        </button>
      </div>

      {!isSidebarCollapsed && <div className="mt-8 rounded-xl border border-[#e1eee4] bg-[#f3faf4] p-3.5">
        <p className="text-[10px] font-bold uppercase tracking-[.13em] text-[#16804d]">
          Current workspace
        </p>
        <div className="mt-2 flex items-center justify-between gap-2">
          <p className="truncate text-sm font-bold text-[#1b2b22]">
            {businessName}
          </p>
          <ChevronDown size={15} className="shrink-0 text-[#829188]" />
        </div>
        <p className="mt-1 text-xs text-[#829188]">
          {industry || "Business workspace"}
        </p>
      </div>}

      <nav className={`${isSidebarCollapsed ? "mt-7" : "mt-7"} flex-1 space-y-6 overflow-y-auto pb-4`}>
        {groups.map((group) => {
          const visibleItems = group.items.filter(([, href]) => allowed(href));
          if (visibleItems.length === 0) return null;

          return (
            <div key={group.label}>
              {!isSidebarCollapsed && <p className="sidebar-label mb-2">{group.label}</p>}
              <div className="space-y-1">
                {visibleItems.map(([label, href, Icon]) => (
                  <Link
                    key={href}
                    href={href}
                    onClick={() => setMobileOpen(false)}
                    title={isSidebarCollapsed ? label : undefined}
                    className={`nav-link ${isSidebarCollapsed ? "justify-center px-2" : ""} ${
                      path === href ||
                      (href !== "/dashboard" && path.startsWith(`${href}/`))
                        ? "active"
                        : ""
                    }`}
                  >
                    <Icon size={17} />
                    {!isSidebarCollapsed && label}
                  </Link>
                ))}
              </div>
            </div>
          );
        })}
      </nav>

      {!isSidebarCollapsed && <div className="mb-3 rounded-xl bg-[#f7f9f6] p-3.5">
        <div className="flex items-center gap-2 text-xs font-semibold text-[#405247]">
          <span className="h-2 w-2 rounded-full bg-[#16a34a]" />
          Your data stays yours
        </div>
        <p className="mt-1.5 text-[11px] leading-5 text-[#829188]">
          You stay in control of your business data and every action.
        </p>
      </div>}

    </>
  );

  return (
    <div className="min-h-screen bg-[#F7F9F6]">
      <aside className={`desktop-sidebar fixed inset-y-0 left-0 z-30 flex flex-col border-r border-[#E5E7EB] bg-white py-6 transition-[width,padding] duration-200 ${sidebarCollapsed ? "w-[76px] px-2" : "w-[252px] px-4"}`}>
        {sidebar}
      </aside>

      <div className={`app-main relative transition-[padding] duration-200 ${sidebarCollapsed ? "lg:pl-[76px]" : "lg:pl-[252px]"}`}>
        <header className="sticky top-0 z-20 flex h-[72px] items-center justify-between border-b border-[#E5E7EB] bg-white/95 px-5 backdrop-blur sm:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              className="rounded-lg p-2 text-[#64736b] hover:bg-[#f4f7f4] lg:hidden"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation"
            >
              <Menu size={20} />
            </button>
            <div className="hidden text-xs font-medium text-[#87938c] sm:block">
              Business workspace
              <span className="mx-2 text-[#c4cec7]">/</span>
              <span className="font-semibold capitalize text-[#35463b]">
                {path.split("/").pop()?.replaceAll("-", " ") || "Overview"}
              </span>
            </div>
            <div className="sm:hidden">
              <Brand compact />
            </div>
          </div>

          <div className="flex items-center gap-3">
            {branches.length > 1 && <div className="flex max-w-[150px] items-center gap-1 rounded-xl border border-[#e3ebe4] bg-white px-2 py-1.5 sm:max-w-none sm:gap-2 sm:px-3">
              <span className="hidden text-[10px] font-bold uppercase tracking-wide text-[#87938c] md:inline">Branch</span>
              <select aria-label="Select active branch context" disabled={branchSaving} value={pendingBranchId ?? activeBranchId} onChange={async (event) => {
                const nextBranchId = event.target.value;
                const nextBranchName = branches.find((branch) => branch.id === nextBranchId)?.name || "All accessible branches";
                if (nextBranchId === activeBranchId) return;
                setBranchSaving(true);
                setPendingBranchId(nextBranchId);
                setBranchError("");
                setBranchNotice("");
                try {
                  const response = await fetch('/api/workspace/branch-context', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({branchId:nextBranchId || null}) });
                  const result = await response.json();
                  if (!response.ok) throw new Error(result.error || 'Unable to change branch.');
                  window.dispatchEvent(new CustomEvent('waypoint:branch-context-changed', {
                    detail: { branchId: nextBranchId },
                  }));
                  setBranchNotice(`Switching to ${nextBranchName}. Updating your workspace…`);
                  router.refresh();
                } catch (error) {
                  setBranchSaving(false);
                  setPendingBranchId(null);
                  setBranchError(error instanceof Error ? error.message : 'Unable to change branch.');
                }
              }} className="max-w-[118px] bg-transparent text-[10px] font-semibold text-[#304137] outline-none sm:max-w-[190px] sm:text-xs">
                {roleKey === "owner" ? <option value="">All accessible branches</option> : (!activeBranchId && <option value="" disabled>Select a branch</option>)}
                {branches.map(branch => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
              </select>
              {branchSaving && <span className="inline-flex items-center gap-1 text-[10px] text-[#16804d]"><span className="h-3 w-3 animate-spin rounded-full border-2 border-[#b8ddc5] border-t-[#16804d]" />Loading…</span>}
            </div>}
            <NotificationBell active={path.startsWith("/dashboard/notifications")} businessId={businessId} userId={userId} />

            <div className="relative" ref={profileMenuRef}>
              <button
                type="button"
                onClick={() => setProfileOpen((open) => !open)}
                aria-label="Open account menu"
                aria-haspopup="menu"
                aria-expanded={profileOpen}
                className="flex items-center gap-2 rounded-full border border-transparent py-1 pl-1 pr-2 transition hover:border-[#e5ebe6] hover:bg-[#f8faf8] focus:outline-none focus:ring-2 focus:ring-[#a9d8b8]"
              >
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#e8f4eb] text-sm font-bold text-[#12613f]">
                  {firstName.slice(0, 1).toUpperCase()}
                </span>
                <span className="hidden text-left sm:block">
                  <span className="block max-w-32 truncate text-xs font-bold text-[#26372d]">
                    {firstName}
                  </span>
                  <span className="block text-[10px] capitalize text-[#87938c]">
                    {roleKey.replaceAll("_", " ")}
                  </span>
                </span>
                <ChevronDown size={15} className={`hidden text-[#87938c] transition sm:block ${profileOpen ? "rotate-180" : ""}`} />
              </button>

              {profileOpen && (
                <div role="menu" aria-label="Account menu" className="absolute right-0 top-[calc(100%+12px)] z-50 w-60 overflow-hidden rounded-2xl border border-[#e5ebe6] bg-white p-2 shadow-[0_18px_50px_rgba(18,37,30,.16)]">
                  <div className="border-b border-[#edf1ed] px-3 py-3">
                    <p className="truncate text-sm font-bold text-[#26372d]">{firstName}</p>
                    <p className="mt-0.5 text-[10px] capitalize text-[#87938c]">{roleKey.replaceAll("_", " ")}</p>
                  </div>
                  <Link href="/dashboard/profile" role="menuitem" onClick={() => setProfileOpen(false)} className="mt-1 flex items-center gap-3 rounded-xl px-3 py-2.5 text-xs font-semibold text-[#405247] transition hover:bg-[#f3f8f3] hover:text-[#087a4b]">
                    <UserRound size={16} /> My Profile
                  </Link>
                  <Link href="/dashboard/settings" role="menuitem" onClick={() => setProfileOpen(false)} className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-xs font-semibold text-[#405247] transition hover:bg-[#f3f8f3] hover:text-[#087a4b]">
                    <Settings2 size={16} /> Settings
                  </Link>
                  <div className="my-1 border-t border-[#edf1ed]" />
                  <form action="/auth/signout" method="post">
                    <button type="submit" role="menuitem" className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-xs font-semibold text-[#b54747] transition hover:bg-[#fff4f3]">
                      <LogOut size={16} /> Sign out
                    </button>
                  </form>
                </div>
              )}
            </div>
          </div>
        </header>

        {branchError && <div role="alert" className="mx-5 mt-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 sm:mx-8">{branchError}</div>}
        {branchNotice && <div role="status" aria-live="polite" className="mx-5 mt-2 flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800 sm:mx-8"><span className="h-2 w-2 animate-pulse rounded-full bg-emerald-600" />{branchNotice}</div>}
        <div className={`admin-route-transition transition-opacity duration-150 ${branchSaving ? "pointer-events-none opacity-50" : "opacity-100"}`} aria-busy={branchSaving}>
          {children}
        </div>
        {branchSaving && <div className="fixed inset-0 z-[60] flex items-center justify-center bg-[#f7f9f6]/55 backdrop-blur-[2px]" role="status" aria-live="polite"><div className="flex items-center gap-3 rounded-2xl border border-[#e2ebe3] bg-white px-5 py-4 shadow-xl"><span className="h-5 w-5 animate-spin rounded-full border-[3px] border-[#d7e9dc] border-t-[#16804d]"/><div><p className="text-sm font-bold text-[#26372d]">Updating branch view</p><p className="mt-0.5 text-xs text-[#718078]">Refreshing records and summaries…</p></div></div></div>}
      </div>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button
            className="absolute inset-0 bg-black/30"
            onClick={() => setMobileOpen(false)}
            aria-label="Close navigation"
          />
          <aside className="absolute inset-y-0 left-0 flex w-[290px] flex-col border-r border-[#e5ebe6] bg-white px-4 py-6 shadow-2xl">
            <div className="mb-4 flex justify-end">
              <button
                onClick={() => setMobileOpen(false)}
                aria-label="Close"
              >
                <X />
              </button>
            </div>
            {sidebar}
          </aside>
        </div>
      )}

      <nav className="mobile-nav fixed inset-x-0 bottom-0 z-30 items-center justify-around border-t border-[#e5ebe6] bg-white/95 px-2 py-2 backdrop-blur lg:hidden">
        {mobileItems
          .filter(([, href]) => allowed(href))
          .map(([label, href, Icon]) => (
            <Link
              key={href}
              href={href}
              onClick={() => setMobileOpen(false)}
              className={`flex min-w-0 flex-col items-center gap-1 px-2 py-1 text-[9px] font-semibold ${
                path === href ? "text-[#16804d]" : "text-[#87938c]"
              }`}
            >
              <Icon size={18} />
              {label}
            </Link>
          ))}
      </nav>
    </div>
  );
}
