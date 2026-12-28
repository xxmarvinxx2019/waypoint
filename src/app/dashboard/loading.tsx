export default function DashboardLoading() {
  return (
    <main className="mx-auto max-w-[1500px] px-5 pb-16 pt-8 sm:px-8 lg:px-10" aria-label="Loading workspace" aria-busy="true">
      <div className="mb-7 flex items-center justify-between gap-4">
        <div className="w-full max-w-md space-y-3">
          <div className="admin-loading-skeleton h-3 w-28 rounded" />
          <div className="admin-loading-skeleton h-8 w-64 rounded-lg" />
          <div className="admin-loading-skeleton h-4 w-80 max-w-full rounded" />
        </div>
        <div className="admin-loading-skeleton hidden h-10 w-32 rounded-xl sm:block" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, index) => <div key={index} className="rounded-2xl border border-[#e7ede8] bg-white p-5"><div className="admin-loading-skeleton h-3 w-24 rounded"/><div className="admin-loading-skeleton mt-4 h-8 w-32 rounded"/><div className="admin-loading-skeleton mt-3 h-3 w-20 rounded"/></div>)}
      </div>
      <div className="mt-5 grid gap-5 xl:grid-cols-[1.5fr_1fr]">
        <div className="rounded-2xl border border-[#e7ede8] bg-white p-5"><div className="admin-loading-skeleton h-5 w-44 rounded"/><div className="admin-loading-skeleton mt-5 h-64 w-full rounded-xl"/></div>
        <div className="rounded-2xl border border-[#e7ede8] bg-white p-5"><div className="admin-loading-skeleton h-5 w-36 rounded"/>{Array.from({ length: 5 }).map((_, index) => <div key={index} className="admin-loading-skeleton mt-5 h-10 w-full rounded-lg"/>)}</div>
      </div>
    </main>
  );
}
