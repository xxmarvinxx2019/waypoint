import { redirect } from 'next/navigation';
import { Sparkles } from 'lucide-react';
import { AssistantChat } from '@/components/assistant/assistant-chat';
import { getWorkspaceAccess, can } from '@/lib/workspace/access';

export default async function AssistantPage() {
  const access = await getWorkspaceAccess();
  if (!access) redirect('/login');
  if (!(can(access, 'automations.view') || can(access, 'reports.view'))) redirect('/dashboard/no-access');

  const { data: business } = await access.db.from('businesses').select('name').eq('id', access.businessId).single();

  return (
    <main className="mx-auto max-w-[1180px] px-5 pb-24 pt-8 sm:px-8 xl:px-10">
      <div className="mb-6">
        <div className="flex items-center gap-2 text-xs font-bold tracking-wide text-[#16804d]"><Sparkles size={15}/> WAYPOINT AI</div>
        <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-[#17251e] sm:text-4xl">Your business, understood.</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-[#718078]">Ask questions about {business?.name || 'your business'} and get practical explanations grounded in the sales, expenses, and inventory records your account is allowed to access.</p>
      </div>
      <AssistantChat />
      <p className="mt-4 text-[10px] leading-5 text-[#9aa59e]">AI responses are decision support, not accounting, tax, or professional financial advice. Always verify important decisions against your source records.</p>
    </main>
  );
}
