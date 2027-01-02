import { cookies } from 'next/headers';
import { RecordManager } from '@/components/workspace/record-manager';
import { getWorkspaceAccess, getAccessibleBranches } from '@/lib/workspace/access';

export default async function FinancePage() {
  const access = await getWorkspaceAccess();
  if (!access) return null;
  const [branches, cookieStore] = await Promise.all([getAccessibleBranches(access), cookies()]);
  const requestedBranchId = cookieStore.get('waypoint_branch_id')?.value || '';
  const activeBranchId = branches.some((branch:any)=>branch.id===requestedBranchId) ? requestedBranchId : '';
  return <RecordManager type="expense" title="Expenses" description="Record day-to-day business spending as it happens. No spreadsheet required." addLabel="Save expense" branches={branches} activeBranchId={activeBranchId} fields={[{key:'description',label:'What was this expense for?',required:true,placeholder:'e.g. Store electricity bill'},{key:'category',label:'Category',options:['Supplies','Rent','Utilities','Payroll','Transportation','Marketing','Maintenance','Taxes & fees','Other']},{key:'amount',label:'Amount (₱)',type:'number',required:true},{key:'date',label:'Expense date',type:'date',required:true},{key:'paymentMethod',label:'Payment method',options:['cash','gcash','maya','bank_transfer','card','other']}]} columns={[{key:'expense_date',label:'Date'},{key:'description',label:'Description'},{key:'category',label:'Category'},{key:'branch_label',label:'Branch / Scope'},{key:'amount',label:'Amount'}]}/>;
}
