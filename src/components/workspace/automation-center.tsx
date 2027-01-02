'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { BellRing, Boxes, CheckCircle2, CirclePause, CirclePlay, Clock3, Plus, ReceiptText, RefreshCw, Trash2, Workflow, X } from 'lucide-react';

type Branch={id:string;name:string};
type Rule={id:string;name:string;rule_type:'low_stock'|'expense_threshold';config:Record<string,any>;status:'active'|'paused';created_at:string};
type Run={id:string;rule_id:string|null;rule_name:string;event_type:string;status:string;message:string;created_at:string};

export function AutomationCenter({branches,currency='PHP'}:{branches:Branch[];currency?:string}){
 const [rules,setRules]=useState<Rule[]>([]),[runs,setRuns]=useState<Run[]>([]);
 const [loading,setLoading]=useState(true),[saving,setSaving]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const [open,setOpen]=useState(false),[name,setName]=useState(''),[type,setType]=useState<'low_stock'|'expense_threshold'>('low_stock');
 const [branchId,setBranchId]=useState('all'),[amount,setAmount]=useState('5000');
 const [busyId,setBusyId]=useState('');
 const money=(v:number)=>new Intl.NumberFormat('en-PH',{style:'currency',currency,maximumFractionDigits:2}).format(v);
 const load=useCallback(async()=>{
  setLoading(true);setError('');
  try{const r=await fetch('/api/workspace/automations',{cache:'no-store'});const d=await r.json();if(!r.ok)throw new Error(d.error||'Unable to load automations.');setRules(d.rules||[]);setRuns(d.runs||[]);}
  catch(e:any){setError(e.message||'Unable to load automations.');}finally{setLoading(false);}
 },[]);
 useEffect(()=>{load()},[load]);
 const active=rules.filter(r=>r.status==='active').length;
 const today=new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Manila'});
 const executionsToday=runs.filter(r=>new Date(r.created_at).toLocaleDateString('en-CA',{timeZone:'Asia/Manila'})===today).length;
 const pending=0;
 const create=async(e:React.FormEvent)=>{
  e.preventDefault();setSaving(true);setError('');setNotice('');
  try{const r=await fetch('/api/workspace/automations',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name,ruleType:type,config:{branchId,...(type==='expense_threshold'?{amount:Number(amount)}:{})}})});const d=await r.json();if(!r.ok)throw new Error(d.error||'Unable to create workflow.');setName('');setOpen(false);setNotice('Workflow created and activated.');await load();}
  catch(e:any){setError(e.message||'Unable to create workflow.');}finally{setSaving(false);}
 };
 const toggle=async(rule:Rule)=>{
  setBusyId(rule.id);setError('');
  try{const r=await fetch('/api/workspace/automations',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:rule.id,status:rule.status==='active'?'paused':'active'})});const d=await r.json();if(!r.ok)throw new Error(d.error||'Unable to update workflow.');setRules(v=>v.map(x=>x.id===rule.id?{...x,status:d.rule.status}:x));}
  catch(e:any){setError(e.message||'Unable to update workflow.');}finally{setBusyId('');}
 };
 const remove=async(rule:Rule)=>{
  if(!window.confirm(`Delete “${rule.name}”? This cannot be undone.`))return;
  setBusyId(rule.id);setError('');
  try{const r=await fetch('/api/workspace/automations',{method:'DELETE',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:rule.id})});const d=await r.json();if(!r.ok)throw new Error(d.error||'Unable to delete workflow.');setRules(v=>v.filter(x=>x.id!==rule.id));setNotice('Workflow deleted.');}
  catch(e:any){setError(e.message||'Unable to delete workflow.');}finally{setBusyId('');}
 };
 const describe=(r:Rule)=>r.rule_type==='low_stock'
  ? `When stock reaches or falls below the product reorder level${r.config.branch_id&&r.config.branch_id!=='all'?` • ${branches.find(b=>b.id===r.config.branch_id)?.name||'Selected branch'}`:' • All accessible branches'} → Notify workflow creator`
  : `When a recorded expense is ${money(Number(r.config.amount||0))} or more${r.config.branch_id&&r.config.branch_id!=='all'?` • ${branches.find(b=>b.id===r.config.branch_id)?.name||'Selected branch'}`:' • All accessible branches'} → Notify workflow creator`;
 return <main className="mx-auto max-w-[1450px] px-5 pb-24 pt-8 sm:px-8">
  <div className="flex flex-wrap items-end justify-between gap-4">
   <div><div className="flex items-center gap-2 text-xs font-semibold text-[#16804d]"><Workflow size={15}/><span className="eyebrow">Workspace</span></div><h1 className="mt-2 text-3xl font-extrabold tracking-tight text-[#17251e]">Automation Center</h1><p className="mt-2 max-w-2xl text-sm leading-6 text-[#718078]">Create reliable business alerts that run when important activity happens in your workspace.</p></div>
   <div className="flex gap-2"><button onClick={load} className="btn-secondary"><RefreshCw size={15}/>Refresh</button><button onClick={()=>setOpen(true)} className="btn"><Plus size={16}/>Create workflow</button></div>
  </div>
  {error&&<div role="alert" className="mt-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</div>}
  {notice&&<div role="status" className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</div>}
  <section className="mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
   {[{label:'Active workflows',value:active,icon:Workflow,tone:'green'},{label:'Executions today',value:executionsToday,icon:CheckCircle2,tone:'green'},{label:'Pending approvals',value:pending,icon:ReceiptText,tone:'gold'},{label:'Recent failures',value:runs.filter(r=>r.status==='failed').length,icon:BellRing,tone:'rose'}].map((m)=>{const I=m.icon;return <div key={m.label} className="rounded-2xl border border-[#e2eae3] bg-white p-4 shadow-[0_2px_12px_rgba(24,48,39,.03)]"><div className="flex items-center justify-between"><span className="text-xs font-semibold text-[#718078]">{m.label}</span><span className="grid h-9 w-9 place-items-center rounded-xl bg-[#edf5ef] text-[#16734b]"><I size={17}/></span></div><div className="mt-2 text-2xl font-extrabold text-[#18382a]">{loading?'—':m.value}</div></div>})}
  </section>
  <section className="mt-7">
   <div className="mb-3 flex items-center justify-between"><div><h2 className="text-lg font-bold text-[#20372b]">Your workflows</h2><p className="mt-1 text-xs text-[#7b8980]">Event-driven rules that respond to changes in your business records.</p></div><span className="text-xs text-[#7b8980]">{rules.length} configured</span></div>
   {loading?<div className="rounded-2xl border border-[#e2eae3] bg-white p-8 text-sm text-[#718078]">Loading workflows…</div>:rules.length===0?<div className="rounded-2xl border border-dashed border-[#cbd9ce] bg-white px-6 py-12 text-center"><span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-[#edf5ef] text-[#16734b]"><Workflow size={22}/></span><h3 className="mt-4 text-base font-bold text-[#20372b]">Start with a useful business alert</h3><p className="mx-auto mt-2 max-w-lg text-sm leading-6 text-[#718078]">Create a low-stock alert or an expense threshold alert. Waypoint will evaluate the rule when matching records are created or updated.</p><button onClick={()=>setOpen(true)} className="btn mt-5"><Plus size={15}/>Create your first workflow</button></div>:
   <div className="grid gap-3 lg:grid-cols-2">{rules.map(rule=><article key={rule.id} className="rounded-2xl border border-[#e2eae3] bg-white p-5 shadow-[0_2px_12px_rgba(24,48,39,.03)]"><div className="flex items-start justify-between gap-3"><div className="flex min-w-0 items-start gap-3"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#edf5ef] text-[#16734b]">{rule.rule_type==='low_stock'?<Boxes size={19}/>:<ReceiptText size={19}/>}</span><div className="min-w-0"><h3 className="font-bold text-[#20372b]">{rule.name}</h3><p className="mt-1 text-xs leading-5 text-[#718078]">{describe(rule)}</p></div></div><span className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold ${rule.status==='active'?'bg-emerald-50 text-emerald-700':'bg-stone-100 text-stone-600'}`}>{rule.status==='active'?'Active':'Paused'}</span></div><div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#edf1ed] pt-3"><span className="text-[11px] text-[#87938b]">Created {new Date(rule.created_at).toLocaleDateString('en-PH')}</span><div className="flex gap-2"><button disabled={busyId===rule.id} onClick={()=>toggle(rule)} className="btn-secondary !px-3 !py-2 text-xs">{rule.status==='active'?<CirclePause size={14}/>:<CirclePlay size={14}/>} {rule.status==='active'?'Pause':'Activate'}</button><button disabled={busyId===rule.id} onClick={()=>remove(rule)} aria-label={`Delete ${rule.name}`} className="rounded-lg border border-rose-200 px-3 text-rose-600 hover:bg-rose-50 disabled:opacity-50"><Trash2 size={15}/></button></div></div></article>)}</div>}
  </section>
  <section className="mt-8 rounded-2xl border border-[#e2eae3] bg-white">
   <div className="border-b border-[#edf1ed] px-5 py-4"><h2 className="font-bold text-[#20372b]">Recent activity</h2><p className="mt-1 text-xs text-[#718078]">A record of workflow alerts that were executed.</p></div>
   {runs.length===0?<div className="px-5 py-9 text-center text-sm text-[#87938b]">No workflow activity yet. Events will appear here after a matching business record is saved.</div>:<div className="divide-y divide-[#edf1ed]">{runs.slice(0,15).map(run=><div key={run.id} className="flex items-start gap-3 px-5 py-3"><span className="mt-1 text-emerald-600"><CheckCircle2 size={16}/></span><div className="min-w-0 flex-1"><p className="text-sm font-semibold text-[#294234]">{run.rule_name}</p><p className="mt-1 text-xs leading-5 text-[#718078]">{run.message}</p></div><time className="shrink-0 text-[10px] text-[#89968e]">{new Date(run.created_at).toLocaleString('en-PH')}</time></div>)}</div>}
  </section>
  <div className="mt-5 rounded-xl bg-[#f0f5f0] px-4 py-3 text-xs leading-5 text-[#617267]">Current supported triggers: inventory reaches its reorder level, and a recorded expense meets a configured amount. Notifications go to the workflow creator. Scheduled reports and a visual multi-step builder are future phases, not represented as active features.</div>
  {open&&<div className="fixed inset-0 z-[80] flex items-center justify-center bg-[#10251b]/45 p-4" role="dialog" aria-modal="true" aria-labelledby="create-automation-title"><form onSubmit={create} className="w-full max-w-lg rounded-2xl border border-[#dfe8e0] bg-white p-6 shadow-2xl"><div className="flex items-center justify-between"><div><h2 id="create-automation-title" className="text-xl font-extrabold text-[#20372b]">Create workflow</h2><p className="mt-1 text-xs text-[#718078]">Choose an event Waypoint should watch.</p></div><button type="button" onClick={()=>setOpen(false)} className="rounded-lg p-2 text-[#718078] hover:bg-[#f2f6f2]" aria-label="Close"><X size={18}/></button></div>
   <label className="mt-5 block text-xs font-bold text-[#405649]">Workflow name<input required minLength={2} maxLength={120} value={name} onChange={e=>setName(e.target.value)} placeholder="e.g. Alert me when Main Branch stock is low" className="mt-2 w-full rounded-xl border border-[#dce6de] px-3 py-2.5 text-sm outline-none focus:border-[#16804d]"/></label>
   <label className="mt-4 block text-xs font-bold text-[#405649]">When this happens<select value={type} onChange={e=>setType(e.target.value as any)} className="mt-2 w-full rounded-xl border border-[#dce6de] bg-white px-3 py-2.5 text-sm"><option value="low_stock">Product reaches its reorder level</option><option value="expense_threshold">An expense reaches an amount</option></select></label>
   {type==='expense_threshold'&&<label className="mt-4 block text-xs font-bold text-[#405649]">Expense amount threshold ({currency})<input required type="number" min="0.01" step="0.01" value={amount} onChange={e=>setAmount(e.target.value)} className="mt-2 w-full rounded-xl border border-[#dce6de] px-3 py-2.5 text-sm"/></label>}
   <label className="mt-4 block text-xs font-bold text-[#405649]">Branch scope<select value={branchId} onChange={e=>setBranchId(e.target.value)} className="mt-2 w-full rounded-xl border border-[#dce6de] bg-white px-3 py-2.5 text-sm"><option value="all">All accessible branches</option>{branches.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
   <div className="mt-4 rounded-xl bg-[#f0f5f0] px-3 py-3 text-xs leading-5 text-[#617267]">{type==='low_stock'?'Waypoint checks the product’s saved reorder level. When stock is at or below that level, it records an execution and sends an in-app notification.':'When an expense is created or its amount is updated to meet this threshold, Waypoint records an execution and sends an in-app notification.'}</div>
   <div className="mt-6 flex justify-end gap-2"><button type="button" onClick={()=>setOpen(false)} className="btn-secondary">Cancel</button><button disabled={saving} type="submit" className="btn">{saving?'Creating…':'Create workflow'}</button></div>
  </form></div>}
 </main>;
}
