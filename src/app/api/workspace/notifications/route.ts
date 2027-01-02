import { NextResponse } from 'next/server';
import { getWorkspaceAccess, can } from '@/lib/workspace/access';

const json=(body:unknown,status=200)=>NextResponse.json(body,{status});

export async function GET(req:Request){
  const access=await getWorkspaceAccess();
  if(!access)return json({error:'Please sign in again.'},401);
  if(access.roleKey!=='owner'&&!can(access,'notifications.view')&&!can(access,'notifications.manage'))return json({error:'You do not have permission to view notifications.'},403);
  const {db,user,businessId}=access;
  // Lightweight badge endpoint: do not scan inventory or reconcile alert conditions
  // when the header only needs an unread count.
  const summary = new URL(req.url).searchParams.get('summary') === '1';
  if (summary) {
    const { count, error } = await db.from('notifications')
      .select('id', { count: 'exact', head: true })
      .eq('business_id', businessId)
      .eq('user_id', user.id)
      .is('read_at', null)
      .is('dismissed_at', null);
    if (error) return json({ error: 'Unable to load notification count.' }, 500);
    return json({ unread: count || 0 });
  }
  const canInventory=access.roleKey==='owner'||can(access,'inventory.view')||can(access,'inventory.manage')||can(access,'products.view')||can(access,'products.manage');
  const canPurchasing=access.roleKey==='owner'||can(access,'purchasing.view')||can(access,'purchasing.manage');
  const alerts:Array<{title:string;message:string;notification_type:string;severity:string;source_key:string;href:string}> = [];
  if(canInventory){
    const {data:stocks}=await db.from('inventory_records').select('id,product_id,quantity_on_hand,reorder_level,branch_id,products(name,sku)').eq('business_id',businessId).limit(2000);
    for(const stock of stocks||[]){
      const p=Array.isArray(stock.products)?stock.products[0]:stock.products;
      const quantity=Number(stock.quantity_on_hand||0),threshold=Number(stock.reorder_level||0);
      if(quantity>threshold)continue;
      const out=quantity<=0;
      const title=out?'Product out of stock':'Low stock alert';
      const name=p?.name||'A product';
      alerts.push({title,message:`${name} has ${quantity} remaining (reorder level: ${threshold}).`,notification_type:'inventory',severity:out?'critical':'warning',source_key:`stock:${stock.id}`,href:'/dashboard/inventory'});
    }
  }
  if(canPurchasing){
    const today=new Date().toISOString().slice(0,10);
    const {data:orders}=await db.from('purchase_orders').select('id,order_number,expected_delivery_date,status,suppliers(name)').eq('business_id',businessId).not('status','in','(received,cancelled,closed)').lt('expected_delivery_date',today).limit(100);
    for(const order of orders||[]){
      const supplier=Array.isArray(order.suppliers)?order.suppliers[0]:order.suppliers;
      alerts.push({title:'Purchase order overdue',message:`${order.order_number||'Purchase order'} from ${supplier?.name||'supplier'} was expected on ${order.expected_delivery_date}.`,notification_type:'purchasing',severity:'warning',source_key:`po-overdue:${order.id}`,href:'/dashboard/purchasing'});
    }
  }
  const {data:subscription}=await db.from('subscriptions').select('id,status,end_date').eq('business_id',businessId).order('created_at',{ascending:false}).limit(1).maybeSingle();
  if(subscription?.status==='active'&&subscription.end_date){
    const end=new Date(subscription.end_date);const days=Math.ceil((end.getTime()-Date.now())/86400000);
    if(days>=0&&days<=30)alerts.push({title:days<=7?'Subscription expires soon':'Subscription renewal reminder',message:`Your Waypoint subscription expires in ${days} day${days===1?'':'s'} (${end.toLocaleDateString('en-PH')}).`,notification_type:'subscription',severity:days<=7?'critical':'warning',source_key:`subscription:${subscription.id}:${end.toISOString().slice(0,10)}`,href:'/subscription-renewal'});
  }
  // Reconcile stock alerts against the current inventory state. A stock alert represents
  // one low/out-of-stock episode: it stays dismissed during that episode, resolves when
  // stock recovers, and is reopened as a fresh unread alert if stock becomes low again.
  const activeStockKeys = new Set(alerts.filter(a=>a.source_key.startsWith('stock:')).map(a=>a.source_key));
  const {data:stockNotices}=await db.from('notifications').select('id,source_key,resolved_at,dismissed_at,read_at').eq('business_id',businessId).eq('user_id',user.id).like('source_key','stock:%').is('resolved_at',null);
  for(const notice of stockNotices||[]){
    if(notice.source_key&&!activeStockKeys.has(notice.source_key)){
      await db.from('notifications').update({resolved_at:new Date().toISOString(),read_at:notice.read_at||new Date().toISOString()}).eq('id',notice.id).eq('business_id',businessId).eq('user_id',user.id);
    }
  }

  // Create non-stock conditions once. Stock conditions use a stable per-record key so
  // low <-> out-of-stock changes update the same episode rather than creating duplicates.
  for(const alert of alerts){
    const legacyKeys=alert.source_key.startsWith('stock:')?[`${alert.source_key}:low`,`${alert.source_key}:out`]:[];
    let {data:existing}=await db.from('notifications').select('id,source_key,resolved_at,dismissed_at,read_at').eq('business_id',businessId).eq('user_id',user.id).eq('source_key',alert.source_key).limit(1).maybeSingle();
    if(!existing&&legacyKeys.length){
      const legacy=await db.from('notifications').select('id,source_key,resolved_at,dismissed_at,read_at').eq('business_id',businessId).eq('user_id',user.id).in('source_key',legacyKeys).order('created_at',{ascending:false}).limit(1).maybeSingle();
      existing=legacy.data;
    }
    if(!existing){
      await db.from('notifications').insert({business_id:businessId,user_id:user.id,title:alert.title,message:alert.message,notification_type:alert.notification_type,severity:alert.severity,source_key:alert.source_key,href:alert.href});
    }else if(existing.resolved_at){
      // A resolved stock condition has become active again: start a new unread episode.
      await db.from('notifications').update({title:alert.title,message:alert.message,severity:alert.severity,href:alert.href,source_key:alert.source_key,created_at:new Date().toISOString(),read_at:null,dismissed_at:null,resolved_at:null}).eq('id',existing.id).eq('business_id',businessId).eq('user_id',user.id);
    }else{
      // Keep a dismissal while the same condition persists, but refresh its details/severity.
      await db.from('notifications').update({title:alert.title,message:alert.message,severity:alert.severity,href:alert.href,source_key:alert.source_key}).eq('id',existing.id).eq('business_id',businessId).eq('user_id',user.id);
    }
  }
  const {data,error}=await db.from('notifications').select('id,title,message,notification_type,severity,href,created_at,read_at,dismissed_at,resolved_at').eq('business_id',businessId).eq('user_id',user.id).is('dismissed_at',null).order('created_at',{ascending:false}).limit(100);
  if(error)return json({error:'Unable to load notifications.'},500);
  return json({notifications:data||[],unread:(data||[]).filter(n=>!n.read_at).length});
}

export async function PATCH(req:Request){
  const access=await getWorkspaceAccess();if(!access)return json({error:'Please sign in again.'},401);
  if(access.roleKey!=='owner'&&!can(access,'notifications.manage')&&!can(access,'notifications.view'))return json({error:'You do not have permission.'},403);
  const body=await req.json().catch(()=>null);const id=String(body?.id||'');const action=String(body?.action||'');
  if(action==='read_all'){
    const {error}=await access.db.from('notifications').update({read_at:new Date().toISOString()})
      .eq('business_id',access.businessId).eq('user_id',access.user.id).is('read_at',null).is('dismissed_at',null);
    if(error)return json({error:'Unable to mark notifications as read.'},500);
    return json({success:true});
  }
  if(!id||!['read','dismiss','resolve'].includes(action))return json({error:'Invalid notification action.'},400);
  const patch=action==='read'?{read_at:new Date().toISOString()}:action==='dismiss'?{dismissed_at:new Date().toISOString()}:{resolved_at:new Date().toISOString(),read_at:new Date().toISOString()};
  const {error}=await access.db.from('notifications').update(patch).eq('id',id).eq('business_id',access.businessId).eq('user_id',access.user.id);
  if(error)return json({error:'Unable to update notification.'},500);
  return json({success:true});
}
