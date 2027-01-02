"use client";
import {useCallback,useEffect,useMemo,useState} from 'react';
import Link from 'next/link';
import {Bell,Boxes,Check,ChevronRight,Clock3,RefreshCw,ShoppingCart,Wallet,CheckCheck,Loader2} from 'lucide-react';

type Notice={id:string;title:string;message:string;notification_type:string;severity:string;href:string|null;created_at:string;read_at:string|null;dismissed_at?:string|null;resolved_at?:string|null};
const iconFor=(type:string)=>type==='inventory'?Boxes:type==='purchasing'||type==='sales'?ShoppingCart:type==='finance'?Wallet:Bell;
const UPDATED='waypoint:notifications-updated';

export function NotificationsCenter(){
 const [items,setItems]=useState<Notice[]>([]),[loading,setLoading]=useState(true),[refreshing,setRefreshing]=useState(false),[error,setError]=useState(''),[filter,setFilter]=useState('all'),[busy,setBusy]=useState<string|null>(null);
 const load=useCallback(async(showLoader=false)=>{
  if(showLoader)setLoading(true);else setRefreshing(true);
  setError('');
  try{const r=await fetch('/api/workspace/notifications',{cache:'no-store'});const d=await r.json();if(!r.ok)throw new Error(d.error||'Unable to load notifications.');setItems(d.notifications||[]);}
  catch(e:any){setError(e.message||'Unable to load notifications.');}
  finally{setLoading(false);setRefreshing(false);}
 },[]);
 useEffect(()=>{void load(true);const onUpdated=()=>void load(false);window.addEventListener(UPDATED,onUpdated);return()=>window.removeEventListener(UPDATED,onUpdated);},[load]);
 async function act(id:string,action:string){
  const previous=items;setBusy(id);setError('');
  if(action==='dismiss')setItems(old=>old.filter(n=>n.id!==id));
  else setItems(old=>old.map(n=>n.id===id?{...n,read_at:new Date().toISOString(),...(action==='resolve'?{resolved_at:new Date().toISOString()}: {})}:n));
  try{const r=await fetch('/api/workspace/notifications',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({id,action})});const d=await r.json();if(!r.ok)throw new Error(d.error||'Unable to update notification.');window.dispatchEvent(new Event(UPDATED));}
  catch(e:any){setItems(previous);setError(e.message||'Unable to update notification.');}
  finally{setBusy(null);}
 }
 async function markAllRead(){
  const previous=items;setBusy('all');setItems(old=>old.map(n=>({...n,read_at:n.read_at||new Date().toISOString()})));
  try{const r=await fetch('/api/workspace/notifications',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'read_all'})});const d=await r.json();if(!r.ok)throw new Error(d.error||'Unable to mark notifications as read.');window.dispatchEvent(new Event(UPDATED));}
  catch(e:any){setItems(previous);setError(e.message||'Unable to update notifications.');}
  finally{setBusy(null);}
 }
 const filtered=useMemo(()=>items.filter(n=>filter==='all'||(filter==='unread'?!n.read_at:n.severity===filter)),[items,filter]);
 const unread=items.filter(n=>!n.read_at).length;
 return <section className="mt-6 overflow-hidden rounded-2xl border border-[#e2e9e3] bg-white shadow-[0_5px_22px_rgba(20,50,30,.04)]">
  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#edf1ed] px-5 py-4">
   <div><p className="text-sm font-extrabold text-[#26372d]">Your alerts <span className="ml-1 rounded-full bg-[#edf7ef] px-2 py-1 text-[10px] text-[#087a4b]">{unread} unread</span></p><p className="mt-1 text-xs text-[#87938c]">Important updates from your workspace and automations.</p></div>
   <div className="flex gap-2">
    {unread>0&&<button disabled={busy!==null} onClick={markAllRead} className="inline-flex items-center gap-2 rounded-lg border border-[#dce8de] px-3 py-2 text-xs font-semibold text-[#16734b] hover:bg-[#f3f8f3] disabled:opacity-50"><CheckCheck size={14}/>Mark all read</button>}
    <button disabled={refreshing} onClick={()=>void load(false)} className="inline-flex items-center gap-2 rounded-lg border border-[#e2e9e3] px-3 py-2 text-xs font-semibold text-[#53645a] hover:bg-[#f8faf8] disabled:opacity-60"><RefreshCw size={14} className={refreshing?'animate-spin':''}/>Refresh</button>
   </div>
  </div>
  <div className="flex flex-wrap gap-2 border-b border-[#edf1ed] px-5 py-3">{[['all','All'],['unread','Unread'],['critical','Critical'],['warning','Warnings']].map(([v,l])=><button key={v} onClick={()=>setFilter(v)} className={`rounded-full px-3 py-1.5 text-[11px] font-semibold ${filter===v?'bg-[#075c43] text-white':'bg-[#f4f7f4] text-[#66766c] hover:bg-[#eaf2eb]'}`}>{l}</button>)}</div>
  {error&&<div role="alert" className="m-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">{error}</div>}
  {loading?<div className="p-12 text-center text-sm text-[#87938c]">Loading notifications…</div>:filtered.length?<div className="divide-y divide-[#f0f3f0]">{filtered.map(n=>{const Icon=iconFor(n.notification_type);return <article key={n.id} className={`flex gap-3 px-5 py-4 transition-colors ${!n.read_at?'bg-[#fbfdfb]':''}`}>
   <span className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${n.severity==='critical'?'bg-rose-50 text-rose-600':n.severity==='warning'?'bg-amber-50 text-amber-700':'bg-[#edf7ef] text-[#087a4b]'}`}><Icon size={18}/></span>
   <div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><h3 className="text-sm font-bold text-[#293a30]">{n.title}</h3>{!n.read_at&&<span className="h-1.5 w-1.5 rounded-full bg-[#087a4b]"/>}<span className={`rounded-full px-2 py-0.5 text-[9px] font-bold uppercase ${n.severity==='critical'?'bg-rose-50 text-rose-700':n.severity==='warning'?'bg-amber-50 text-amber-700':'bg-slate-100 text-slate-600'}`}>{n.severity||'info'}</span></div>
    <p className="mt-1 text-xs leading-5 text-[#718078]">{n.message}</p><p className="mt-2 flex items-center gap-1 text-[10px] text-[#9aa59e]"><Clock3 size={11}/>{new Date(n.created_at).toLocaleString('en-PH')}</p>
    <div className="mt-3 flex flex-wrap items-center gap-2">{n.href&&<Link href={n.href} onClick={()=>{if(!n.read_at)void act(n.id,'read')}} className="inline-flex items-center gap-1 rounded-lg bg-[#075c43] px-3 py-2 text-[10px] font-bold text-white">View details <ChevronRight size={12}/></Link>}{!n.read_at&&<button disabled={busy!==null} onClick={()=>void act(n.id,'read')} className="rounded-lg border border-[#e2e9e3] px-3 py-2 text-[10px] font-semibold text-[#53645a] disabled:opacity-50">Mark read</button>}<button disabled={busy!==null} onClick={()=>void act(n.id,'dismiss')} className="rounded-lg px-2 py-2 text-[10px] font-semibold text-[#87938c] hover:bg-[#f4f7f4] disabled:opacity-50">{busy===n.id?<Loader2 size={13} className="animate-spin"/>:'Dismiss'}</button></div>
   </div></article>})}</div>:<div className="px-6 py-16 text-center"><span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#edf7ef] text-[#16804d]"><Check size={24}/></span><h2 className="mt-4 text-sm font-extrabold text-[#35463b]">You're all caught up</h2><p className="mx-auto mt-2 max-w-md text-xs leading-5 text-[#87938c]">When important sales, inventory, purchasing or automation activity happens, you'll see an alert here.</p></div>}
 </section>;
}
