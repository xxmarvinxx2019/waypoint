import { createClient } from '@/lib/supabase/server';
import { redirect } from 'next/navigation';
import { ManualEntry } from '@/components/workspace/manual-entry';

export default async function EnterDataPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login');
  const { data: membership } = await supabase.from('business_memberships').select('business_id').eq('user_id', user.id).eq('status', 'active').limit(1).maybeSingle();
  if (!membership) redirect('/onboarding');
  const { data: products } = await supabase.from('products').select('id,name,sku,selling_price,unit_cost').eq('business_id', membership.business_id).eq('status','active').order('name').limit(500);
  const { data: customers } = await supabase.from('customers').select('id,name').eq('business_id', membership.business_id).order('name').limit(500);
  return <ManualEntry products={products || []} customers={customers || []}/>;
}
