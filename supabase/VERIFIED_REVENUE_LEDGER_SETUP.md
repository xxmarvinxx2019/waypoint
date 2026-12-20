# Waypoint verified revenue ledger

Run `migrations/20261211_waypoint_verified_revenue_ledger.sql` once in the Supabase SQL Editor.

What it does:
- Creates `verified_revenue_ledger` as the single source of truth for verified receipts.
- Backfills existing approved/account-issued Early Access requests and approved subscription payments.
- Adds database triggers so new approvals are recorded automatically.
- Uses a unique `(source_type, source_id, entry_type)` constraint so approving and later provisioning the same Early Access request cannot double-count it.
- Updates `admin_get_platform_overview()` to sum the ledger.
- Restricts ledger reads to authenticated platform administrators; ledger writes happen only through database triggers.

After running it:
1. Reload `/admin` and use Refresh data. Existing three Early Access payments should show PHP 2,970.
2. Open `/admin/revenue` to view the transaction ledger.
3. Future access-request approvals and subscription-payment approvals will be recorded automatically.

The ledger represents verified cash receipts, not accounting profit or total contract value. Refunds should be recorded as separate negative `refund` entries with a unique `source_type='refund_adjustment'` source ID; do not edit or delete original payment entries.

The migration is designed to be safely re-run: historical backfill uses the unique source key and `ON CONFLICT DO NOTHING`.
