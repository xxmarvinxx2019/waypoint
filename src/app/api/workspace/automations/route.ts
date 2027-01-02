import { NextResponse } from 'next/server';
import { getWorkspaceAccess, getAccessibleBranches, can } from '@/lib/workspace/access';

const json=(body:unknown,status=200)=>NextResponse.json(body,{status});
const allowed=(a:any)=>a.roleKey==='owner'||can(a,'automations.manage');
const validType=(v:any)=>v==='low_stock'||v==='expense_threshold';

export async function GET(){
 const access=await getWorkspaceAccess();
 if(!access)return json({error:'Please sign in again.'},401);
 if(access.roleKey!=='owner'&&!can(access,'automations.view')&&!can(access,'automations.manage'))return json({error:'You do not have permission to view automations.'},403);
 const [rules,runs]=await Promise.all([
  access.db.from('automation_rules').select('id,name,rule_type,config,status,created_at,updated_at').eq('business_id',access.businessId).order('created_at',{ascending:false}),
  access.db.from('automation_runs').select('id,rule_id,rule_name,event_type,status,message,created_at').eq('business_id',access.businessId).order('created_at',{ascending:false}).limit(30)
 ]);
 if(rules.error)return json({error:rules.error.message},400);
 return json({rules:rules.data||[],runs:runs.data||[]});
}

export async function POST(request:Request){
 const access=await getWorkspaceAccess();
 if(!access)return json({error:'Please sign in again.'},401);
 if(!allowed(access))return json({error:'You do not have permission to manage automations.'},403);
 let body:any;try{body=await request.json()}catch{return json({error:'Invalid request.'},400)}
 const name=String(body.name||'').trim(),ruleType=body.ruleType,config=body.config||{};
 if(name.length<2||name.length>120||!validType(ruleType))return json({error:'Enter a name and choose a supported workflow.'},400);
 if(ruleType==='expense_threshold'&&(!Number.isFinite(Number(config.amount))||Number(config.amount)<=0))return json({error:'Enter an expense threshold greater than zero.'},400);
 const branchId=String(config.branchId||'all');
 if(branchId!=='all'){
  const branches=await getAccessibleBranches(access);
  if(!branches.some((b:any)=>b.id===branchId))return json({error:'That branch is not available to your account.'},403);
 }
 const clean={branch_id:branchId,...(ruleType==='expense_threshold'?{amount:Number(config.amount)}:{})};
 const {data,error}=await access.db.from('automation_rules').insert({business_id:access.businessId,created_by:access.user.id,name,rule_type:ruleType,config:clean,status:'active'}).select('id,name,rule_type,config,status,created_at,updated_at').single();
 if(error)return json({error:error.message},400);
 return json({rule:data},201);
}

export async function PATCH(request:Request){
 const access=await getWorkspaceAccess();
 if(!access)return json({error:'Please sign in again.'},401);
 if(!allowed(access))return json({error:'You do not have permission to manage automations.'},403);
 let body:any;try{body=await request.json()}catch{return json({error:'Invalid request.'},400)}
 const id=String(body.id||''),status=body.status;
 if(!id||!['active','paused'].includes(status))return json({error:'Invalid workflow update.'},400);
 const {data,error}=await access.db.from('automation_rules').update({status,updated_at:new Date().toISOString()}).eq('id',id).eq('business_id',access.businessId).select('id,status').single();
 if(error)return json({error:error.message},400);
 return json({rule:data});
}

export async function DELETE(request:Request){
 const access=await getWorkspaceAccess();
 if(!access)return json({error:'Please sign in again.'},401);
 if(!allowed(access))return json({error:'You do not have permission to manage automations.'},403);
 let body:any;try{body=await request.json()}catch{return json({error:'Invalid request.'},400)}
 const id=String(body.id||'');if(!id)return json({error:'Choose a workflow to delete.'},400);
 const {error}=await access.db.from('automation_rules').delete().eq('id',id).eq('business_id',access.businessId);
 if(error)return json({error:error.message},400);
 return json({success:true});
}
