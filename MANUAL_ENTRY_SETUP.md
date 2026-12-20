# Waypoint manual business entry

This update adds a manual-entry workspace for businesses that are new to digital tools or currently keep records in handwritten books.

## Included
- Daily sales summaries by cash, GCash, Maya, and bank transfer.
- Individual sale totals by date and payment method.
- Product creation with cost, selling price, unit, opening stock, and reorder threshold.
- Opening inventory movement history.
- Expense entry with category, date, description, amount, and payment method.
- Customer directory entry.
- Opening balance register for cash/bank, receivables, payables, other assets, and other liabilities.
- First-use dashboard paths for Start fresh, Import existing data, and Connect business systems.

## Database migration
Run `supabase/migrations/20261211_waypoint_manual_entry_opening_balances.sql` in Supabase SQL Editor once. Do not rerun the original schema or previous migrations.

## Use
Sign in to an existing customer account and open `/dashboard/enter-data`, or select **Enter data manually** from the workspace sidebar. The dashboard's empty-state welcome panel also offers **Start fresh**.

## Data semantics
- Daily summaries create one sales record per payment method. They do not create item-level sales or reduce product inventory.
- Individual sale entry records a transaction total only. It does not imply item-level product attribution or stock deduction.
- Product opening stock is saved in inventory records and an `opening` inventory movement.
- Opening balances are stored separately and are not counted as sales revenue.
- Detailed POS-style sales with line items, automatic stock deduction, returns, and reconciliation remain a separate workflow milestone.

## Security and validation
The API uses the signed-in Supabase session, resolves the active business membership server-side, and writes through the user's Supabase client so database RLS remains in force. Do not add a service-role key to the browser.
