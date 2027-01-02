# Overview net profit and expense visibility fix

## What changed
- Overview now distinguishes Sales Revenue, Gross Profit, Operating Expenses, and Net Profit.
- Net Profit is calculated as Gross Profit less recorded active operating expenses.
- Overview and Business Intelligence expense queries now include only `status = 'active'` records.
- Business Intelligence now includes business-wide expenses in selected-branch context, while selected-branch net profit continues to subtract only branch-specific expenses. Shared costs are not silently allocated to a branch.
- Net profit remains unavailable (`—`) when complete item-level cost snapshots are missing, because gross profit cannot be reliably established.

## Reporting scope
- Overview: last 30 days, Manila calendar dates.
- All accessible branches: branch expenses plus business-wide expenses, with business-wide costs counted once.
- Selected branch: selected branch expenses plus business-wide expenses shown in the expense total; net profit subtracts branch-specific expenses only and explicitly notes shared costs are excluded.

## Verification
- Source-level checks confirmed both dashboard queries filter active expenses and both Overview/Intelligence expose a net-profit metric.
- Full Next.js production build was not run in this environment; install dependencies and run `npm run build` before deployment.
