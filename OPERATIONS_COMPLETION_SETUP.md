# Waypoint Operations Completion — Setup

This update completes the operational workflows that were previously listed as outstanding: record editing and archiving, purchasing and receiving, sale returns/refunds/voids with review, and private expense receipt attachments.

## Apply the migration

Run this file once in Supabase SQL Editor, after the earlier Waypoint schema and operations migrations:

`supabase/migrations/20261213_waypoint_complete_operations.sql`

Do not rerun the original database setup or the earlier migrations.

The migration:
- Adds soft-archive status fields and sale void/refund tracking.
- Adds adjustment request and adjustment line-item tables.
- Adds private receipt metadata tables and a private Supabase Storage bucket.
- Adds database functions for purchase-order creation, receiving stock, requesting sale adjustments, and approving/rejecting them.
- Applies membership/permission checks to the database functions and receipt access.

## New workspace pages

- `/dashboard/purchasing` — create purchase orders and receive outstanding stock. Receiving posts inventory movements and updates on-hand quantities.
- `/dashboard/sales-adjustments` — submit return/refund/void requests and review pending requests. Approved returns/voids restore the relevant stock quantities; refunds update the refunded amount on the sale.
- Inventory — edit and archive products.
- Expenses, Customers, Suppliers — edit and archive active records.
- Expenses — attach and view private receipt files (JPG, PNG, WEBP, PDF; 10 MB maximum).

## Important behavior

- Archive is a soft archive. It does not physically delete business history.
- Purchase receiving is transactional in the database function. The UI currently offers receive-all-outstanding; the database function supports partial quantities if a partial-receiving UI is added later.
- Return requests currently return all quantities on the selected sale; a per-line partial-return selector is a follow-up refinement.
- Refunds are approval-controlled and update the sale's refunded amount. Actual money movement still happens outside Waypoint through the business's selected payment channel; the app records the refund decision, not an external payment-provider payout.
- Expense receipts are stored in a private bucket and served with short-lived signed URLs. The current UI attaches receipts to expenses; purchase-order document attachment is not exposed yet.
- The application uses the existing business membership and permission system. Users need the relevant `sales.manage`, `inventory.manage`, or `finance.manage` permission.

## Run locally

Preserve the existing `.env.local`, then run:

```bash
npm install
npm run dev
```

Before production deployment, run `npm run build`, test the migration on a staging Supabase project, and verify permissions for each business role and branch.
