import { Activity, ShieldCheck } from "lucide-react";

export default function AdminLoading() {
  return (
    <div className="admin-loading min-h-[calc(100vh-56px)] px-4 py-8 sm:px-7 lg:px-10" role="status" aria-live="polite">
      <div className="mx-auto max-w-[1500px]">
        <div className="mb-8 flex items-center gap-3">
          <span className="admin-loading-mark"><Activity size={19}/></span>
          <div><p className="text-sm font-extrabold text-[#183328]">Preparing your workspace</p><p className="mt-1 text-xs text-[#87958c]">Securely loading platform administration</p></div>
          <span className="ml-auto inline-flex items-center gap-1.5 rounded-full border border-[#dce9df] bg-white px-3 py-2 text-[10px] font-bold text-[#16804d]"><ShieldCheck size={13}/> Secure session</span>
        </div>
        <div className="admin-loading-skeleton mb-7 h-28 rounded-3xl"/>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{[1,2,3,4].map(x=><div key={x} className="admin-loading-skeleton h-36 rounded-2xl"/>)}</div>
        <div className="mt-5 grid gap-4 xl:grid-cols-[1.1fr_.9fr]"><div className="admin-loading-skeleton h-72 rounded-2xl"/><div className="admin-loading-skeleton h-72 rounded-2xl"/></div>
        <span className="sr-only">Loading administration page</span>
      </div>
    </div>
  );
}
