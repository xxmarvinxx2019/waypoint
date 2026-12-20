export default function DashboardLoading(){
 return <main className="mx-auto max-w-[1540px] px-5 pb-24 pt-8 sm:px-8 lg:px-10" aria-label="Loading workspace page" aria-busy="true">
  <div className="mb-2 h-3 w-32 animate-pulse rounded bg-[#e4ebe5]"/>
  <div className="h-9 w-72 max-w-full animate-pulse rounded-lg bg-[#e4ebe5]"/>
  <div className="mt-3 h-4 w-96 max-w-full animate-pulse rounded bg-[#edf1ed]"/>
  <div className="mt-7 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{[1,2,3].map(i=><div key={i} className="h-24 animate-pulse rounded-2xl border border-[#e5ebe6] bg-white"/>)}</div>
  <section className="mt-6 overflow-hidden rounded-2xl border border-[#e5ebe6] bg-white">
   <div className="flex items-center justify-between border-b border-[#edf1ed] p-5"><div className="h-5 w-36 animate-pulse rounded bg-[#e4ebe5]"/><div className="h-9 w-28 animate-pulse rounded-lg bg-[#edf1ed]"/></div>
   <div className="space-y-4 p-5">{[1,2,3,4,5].map(i=><div key={i} className="h-10 animate-pulse rounded-lg bg-[#f1f5f1]"/>)}</div>
  </section>
 </main>
}
