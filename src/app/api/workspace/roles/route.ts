import { NextRequest, NextResponse } from 'next/server';
import { createClient as createAdminClient } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/server';

const fail=(message:string,status=400)=>NextResponse.json({error:message},{status});
async function ctx(){
 const db=await createClient(); const {data:{user}}=await db.auth.getUser();
 if(!user)return {error:fail('Please sign in again.',401)};
 const {data:m}=await db.from('business_memberships').select('business_id,roles(role_key)').eq('user_id',user.id).eq('status','active').limit(1).maybeSingle();
 if(!m)return {error:fail('Active workspace membership required.',403)};
 const r=Array.isArray((m as any).roles)?(m as any).roles[0]:(m as any).roles;
 if(r?.role_key!=='owner')return {error:fail('Only the workspace Owner can configure roles and permissions.',403)};
 const secret=process.env.SUPABASE_SECRET_KEY||process.env.SUPABASE_SERVICE_ROLE_KEY, url=process.env.NEXT_PUBLIC_SUPABASE_URL;
 if(!secret||!url)return {error:fail('Server admin credentials are not configured.',500)};
 return {db,businessId:m.business_id,user,admin:createAdminClient(url,secret,{auth:{autoRefreshToken:false,persistSession:false}})};
}
export async function GET(){
 const c=await ctx();if('error'in c)return c.error;
 const [{data:roles,error:re},{data:permissions,error:pe}]=await Promise.all([
  c.db.from('roles').select('id,name,role_key').eq('business_id',c.businessId).order('name'),
  c.db.from('permissions').select('id,permission_key').order('permission_key')
 ]);
 if(re||pe)return fail(re?.message||pe?.message||'Could not load roles.',500);
 const ids=(roles||[]).map(x=>x.id);
 const {data:grants,error:ge}=ids.length?await c.db.from('role_permissions').select('role_id,permission_id').in('role_id',ids):{data:[],error:null};
 if(ge)return fail(ge.message,500);
 return NextResponse.json({roles:roles||[],permissions:permissions||[],grants:grants||[]});
}
export async function POST(req:NextRequest){
 const c=await ctx();if('error'in c)return c.error;
 const b=await req.json().catch(()=>({}));const name=String(b.name||'').trim();
 const keys=Array.isArray(b.permissionIds)?[...new Set(b.permissionIds.map(String))]:[];
 if(name.length<2||name.length>60)return fail('Role name must be between 2 and 60 characters.');
 const {data:known,error:ke}=await c.db.from('permissions').select('id').in('id',keys);
 if(ke)return fail(ke.message,500);if((known||[]).length!==keys.length)return fail('One or more selected permissions are invalid.');
 const roleKey='custom_'+name.toLowerCase().replace(/[^a-z0-9]+/g,'_').replace(/^_|_$/g,'').slice(0,35)+'_'+crypto.randomUUID().slice(0,8);
 const {data:role,error:re}=await c.admin.from('roles').insert({business_id:c.businessId,name,role_key:roleKey}).select('id,name,role_key').single();
 if(re)return fail(re.message,400);
 if(keys.length){const {error:ge}=await c.admin.from('role_permissions').insert(keys.map(permission_id=>({role_id:role.id,permission_id})));if(ge){await c.admin.from('roles').delete().eq('id',role.id).eq('business_id',c.businessId);return fail(ge.message,400);}}
 return NextResponse.json({success:true,role});
}
export async function PATCH(req:NextRequest){
 const c=await ctx();if('error'in c)return c.error;
 const b=await req.json().catch(()=>({}));const roleId=String(b.roleId||'');
 if(!roleId)return fail('Role is required.');
 const {data:role,error:re}=await c.db.from('roles').select('id,role_key').eq('id',roleId).eq('business_id',c.businessId).single();
 if(re||!role)return fail('Role not found.',404);
 if(role.role_key==='owner')return fail('The Owner role is protected and cannot be edited.',403);
 const keys=Array.isArray(b.permissionIds)?[...new Set(b.permissionIds.map(String))]:[];
 const {data:known,error:ke}=await c.db.from('permissions').select('id').in('id',keys);
 if(ke)return fail(ke.message,500);if((known||[]).length!==keys.length)return fail('One or more selected permissions are invalid.');
 const secret=process.env.SUPABASE_SECRET_KEY||process.env.SUPABASE_SERVICE_ROLE_KEY,url=process.env.NEXT_PUBLIC_SUPABASE_URL;
 if(!secret||!url)return fail('Server admin credentials are not configured.',500);
 const admin=createAdminClient(url,secret,{auth:{autoRefreshToken:false,persistSession:false}});
 const {error:de}=await admin.from('role_permissions').delete().eq('role_id',roleId);if(de)return fail(de.message,400);
 if(keys.length){const {error:ie}=await admin.from('role_permissions').insert(keys.map(permission_id=>({role_id:roleId,permission_id})));if(ie)return fail(ie.message,400);}
 return NextResponse.json({success:true});
}
