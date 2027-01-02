# Expense branch scope and profit update

- Expense entry now supports Branch-specific and Business-wide scopes.
- Branch-specific entries require an explicitly selected branch from the user's accessible active branches.
- Business-wide entries are stored with `expenses.branch_id = NULL`; this is supported by the existing branch-scope migration (`20261224_waypoint_branch_scope_enforcement.sql`).
- The manual-entry API validates the requested branch against `getAccessibleBranches` before inserting.
- Financial analytics now displays the scope/branch label for each expense.
- Overview expense queries include business-wide expenses in the consolidated view and in the selected branch's expense context.
- Net profit is displayed only when item-level cost snapshots are available. Consolidated net profit subtracts all recorded expenses. Selected-branch net profit subtracts only branch-specific expenses; business-wide costs are not allocated to individual branches and are explicitly identified as not allocated.

No database migration is required for this update because `expenses.branch_id` already exists and is nullable.
