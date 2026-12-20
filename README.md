# Waypoint

Waypoint is a Business Intelligence & Automation workspace for SMEs. This project uses the approved Waypoint visual direction: forest-green brand identity, the exact curved-path emblem/wordmark, Manrope headings, Inter interface typography, warm neutral surfaces, and a clean premium business dashboard.

## Included in this starter

- Next.js App Router + TypeScript
- Tailwind CSS v4
- Supabase browser/server clients using the **Publishable key** (`NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`)
- Supabase session refresh middleware
- Admin-issued customer access and login screen (no public registration)
- Business workspace onboarding using `public.create_business_workspace`
- Responsive business dashboard shell using real authenticated user and workspace data
- Empty states that do not invent business metrics before data is connected

## Requirements

- Node.js 20.9 or newer
- npm
- A Supabase project with the Waypoint SQL setup already applied

## Run locally

1. Extract this folder and open it in VS Code.
2. Install packages:

   ```bash
   npm install
   ```

3. Copy `.env.example` to `.env.local`.
4. In Supabase, open **Project Settings → API Keys** and copy the Project URL and **Publishable key**.
5. Add them to `.env.local`:

   ```env
   NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
   NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
   ```

6. Start the development server:

   ```bash
   npm run dev
   ```

7. Open http://localhost:3000.

## First-use flow

1. Customers submit their business/contact details and payment proof through `/request-access`.
2. A platform administrator verifies the payment and provisions the customer account and workspace.
3. The administrator creates the Auth account directly in Waypoint Admin. No invitation email is sent; a temporary password is shown once for secure handoff, and the customer must replace it on first login.
4. The customer signs in at `/login` using the issued account credentials.
5. The customer opens their provisioned `/dashboard`.

## Security notes

- The Publishable key is intended for public client applications. It does not replace database authorization. **Row Level Security (RLS) must be enabled and correctly tested on every tenant-owned table.**
- Never expose a Supabase Secret key or legacy `service_role` key in browser code or any `NEXT_PUBLIC_` variable.
- The initial database setup still needs a dedicated security review, including branch-level read restrictions, cross-business isolation, storage policies, and privileged payment/admin operations.
- The dashboard currently shows honest empty states. It does not display fabricated sales, profit, order, or inventory figures.

## Current implementation boundary

This is the application foundation and first dashboard UI milestone, not the complete Waypoint product. Data import, Google Sheets integration, analytics queries, AI insights, automations, billing workflows, and platform administration remain to be implemented in subsequent milestones.

## Early Access, demo requests and payment setup

The approved landing page is implemented as a native Next.js App Router React page in `src/app/landing-page.tsx`, with its styling in `src/app/landing.css`. There is no standalone HTML landing page. The added routes are:

- `/request-access` — public ₱990 one-time Early Access request and payment-proof submission. Customers do not need an account before payment approval.
- `/demo` — demo request form. Requests are saved for administrator follow-up; preferred times are not automatically booked.
- `/admin/payments` — platform-admin review queue. Approval activates 365 days; rejection records a reason and does not activate access.
- `/admin/payment-methods` — platform-admin setup for actual GCash, Maya, and bank transfer details and optional QR images.
- `/login` — existing sign-in route.

### Required Supabase migration

After the original Waypoint schema has been applied, run `supabase/migrations/20261210_waypoint_launch_access.sql` in the Supabase SQL Editor. This adds the Early Access plan, demo request table, secure payment submission and verification RPCs, and separate storage buckets/policies for private customer receipts and public payment QR images.

Then sign in using an account that has the `platform_admin` role and open `/admin/payment-methods`. Add the real receiving account details and QR images. No payment account number or QR is hard-coded into the application. The checkout intentionally remains unavailable until at least one active payment method has been configured.

Customers do not create accounts themselves. They submit their details and payment proof first. The receipt is private; a payment remains pending until an administrator reviews it. Do not activate a subscription from the browser or treat receipt upload as approval.

### Before production

- Add a verified email / spam-control strategy to demo requests.
- Configure transactional email for demo follow-up, payment receipt confirmation, approval and rejection.
- Test the migration and payment RPCs in a non-production Supabase project first.
- Verify `platform_admin` role assignment and test with separate customer/admin accounts.
- Complete branch-level RLS review, Storage review, rate limiting, monitoring, backups, and end-to-end payment tests before launch.

## Paid Early Access request flow (admin-issued accounts)

Customers do **not** self-register. They submit their business/contact details and ₱990 payment proof at `/request-access`. Requests appear under `/admin/payments` for a platform administrator.

After confirming payment:
1. Change the request to **Approved** in `/admin/payments`.
2. In Waypoint Admin → Payment verification, create the customer account after payment approval. Share the generated temporary password through a secure channel; the customer must set a new password on first login.
3. Return to the approved request and use **Create workspace & activate 12 months**. The admin-only RPC creates the business workspace, owner membership, and 365-day Early Access subscription.
4. Send the customer the sign-in instructions securely.

Run the additional migration `supabase/migrations/20261210_waypoint_access_requests.sql` after the previous launch migration. This creates the public access-request intake table, private receipt-upload policies, and the admin provisioning RPC. Do not rerun the original full database setup.

Public registration has been removed. There is no `/register` page or self-service account creation. Existing customers use `/login`; new customers request access and wait for administrator-issued credentials after payment approval.

## Platform administrator access

Waypoint has a separate administrator sign-in at `/admin/login` and a protected control center at `/admin`. The standard `/login` also routes users with the `platform_admin` role to `/admin` after authentication. Public admin registration is intentionally disabled.

### Assign the first platform administrator

1. Create/invite your own administrator user in Supabase Authentication (or use an existing account you control).
2. In Supabase SQL Editor, run the following once, replacing the email with the exact administrator email:

```sql
insert into public.platform_user_roles (user_id, role_key)
select id, 'platform_admin'
from auth.users
where lower(email) = lower('YOUR_ADMIN_EMAIL')
on conflict (user_id, role_key) do nothing;
```

3. Visit `/admin/login` and sign in with that account.

Do not expose public admin registration or allow a customer to assign themselves the `platform_admin` role. Only a trusted project owner should run the role-assignment SQL.

### Admin dashboard migration

After the original Waypoint schema and the existing launch/access-request migrations, run:

`supabase/migrations/20261210_waypoint_platform_admin_dashboard.sql`

This adds a role-checked, server-side RPC for the admin overview metrics and recent business/request summaries. The dashboard does not query cross-tenant tables directly from the browser.

## Business workspace dashboard milestone

The authenticated customer workspace now has a persistent responsive navigation shell and data-backed Overview, Sales Analytics, Inventory Intelligence, Financial Analytics, Customer Analytics, AI Assistant, Automations, Reports, Data Sources, Import Data, Team & Branches, Notifications, and Settings sections.

The Overview reads the signed-in user's active business workspace through Supabase RLS and calculates its 30-day sales revenue, transaction count, inventory value, expense total, low-stock signals, recent transactions, and connected data-source status from actual business records. Gross profit is intentionally shown only when sale-item cost snapshots are available; missing cost data is never treated as zero cost.

### CSV import

The first import workflow supports CSV files for sales, products, expenses, and customers. It includes file selection, type selection, header detection, editable column mapping, a five-row preview, required-field validation, row-level error logging, import history, and a completion summary. Files are limited to 5,000 rows per request in this initial release. The browser sends parsed rows to an authenticated server route; the route resolves the active workspace from the session and writes with the user's Supabase session/RLS permissions.

Run the additional migration after the existing Waypoint schema and revenue-ledger migrations:

`supabase/migrations/20261211_waypoint_workspace_data_import_permissions.sql`

This adds the missing authorized write policy for registering `data_sources`; the existing `integrations.manage` permission continues to protect imports and imported business records.

### Current implementation boundary

The workspace navigation and module surfaces are in place, and the Overview, read-only analytics tables, and CSV import path use actual database records. The following larger product capabilities remain separate implementation milestones and are not represented as complete merely because their navigation is present: Google Sheets OAuth/synchronization, POS/accounting direct integrations, two-way sync and conflict resolution, AI provider-backed question answering/forecasting, workflow builder and execution engine, scheduled report generation/delivery, full team invitation/role management, branch-level administration, and detailed workspace settings. These should be implemented with their server-side permissions, background processing, audit trails, and end-to-end tests before production launch.

## Waypoint daily operations milestone (2026-12-12)

This milestone shifts the customer workspace from an import-first experience to everyday business operations. Import remains optional.

### Included workflows
- Dashboard quick actions for New sale, Add product/stock, Record expense, and Add customer.
- Sales & checkout (`/dashboard/sales`): product catalog, cart quantities, optional customer, payment method, discount, reference, recent sales. Checkout calls `workspace_checkout` which validates workspace/branch access, checks stock, writes the sale and item snapshots, deducts inventory, and writes stock movements in one database transaction.
- Inventory & products (`/dashboard/inventory`): create products with opening stock, list product and stock levels, receive stock, record positive adjustments/returns, and write off damaged stock. Stock cannot be reduced below zero.
- Expenses (`/dashboard/finance`): create and list dated, categorized expenses.
- Customers (`/dashboard/customers`): create and list customer records.
- Suppliers (`/dashboard/suppliers`): create and list supplier contacts.
- Existing daily sales summary, individual historical sales entry, opening balances, and optional Excel/CSV import are retained.

### Required migration
Run `supabase/migrations/20261212_waypoint_daily_operations.sql` once in Supabase SQL Editor after the previously installed Waypoint migrations. It creates the security-checked, transactional checkout and inventory RPC functions. It does not replace or rerun the original schema, verified revenue ledger, or prior migrations.

### Important implementation boundaries
- The POS requires an active branch and the workspace member must have `sales.manage` permission; product and stock operations require `inventory.manage`.
- A POS checkout is atomic: if any product is unavailable or stock is insufficient, the sale is not partially saved and stock is not partially deducted.
- Expense/customer/supplier forms create records and show recent records. Full edit/archive workflows, supplier purchase orders, supplier invoice matching, refunds/void approvals, receipt attachments, and branch selector support are not part of this milestone yet.
- Detailed POS sales contain item-level product snapshots and stock movements. Daily summaries and simple historical sale entries remain aggregate records and do not imply product-level detail.
- Existing database RLS policies remain in place; the new security-definer functions explicitly verify membership, permissions, branch access and product ownership.

### Run locally
Preserve your existing `.env.local`, install dependencies with `npm install`, run `npm run dev`, and test with a non-production workspace before deploying. Apply the migration before using POS checkout or the new product/stock RPCs.


## Complete daily operations update

See [OPERATIONS_COMPLETION_SETUP.md](./OPERATIONS_COMPLETION_SETUP.md) for the final operational workflows and the additional Supabase migration required for record editing/archiving, purchase orders and receiving, sales adjustments, and private expense receipts.


## Data management navigation

The customer workspace keeps data migration tools permanently available in a dedicated **Data management** sidebar group:
- Import data (`/dashboard/import`)
- Import history (`/dashboard/import-history`)
- Data sources (`/dashboard/data-sources`)
- Synchronization (`/dashboard/synchronization`)

Importing is optional. Businesses can continue to create and manage records directly in Waypoint. The import workflow accepts CSV and Excel workbooks (`.xlsx` / `.xls`); Excel files use the first worksheet for the current import flow. Import records and processing outcomes are visible in Import history.


## Inventory availability and negative-stock protection

The POS catalog only displays active products with positive on-hand stock at the selected active branch. Product cards show the available quantity; cart quantities cannot exceed that quantity in the UI. Checkout continues to call the atomic `workspace_checkout` database function, which locks and rechecks stock before writing the sale and stock movements. A new migration `20261214_waypoint_prevent_negative_inventory.sql` adds a database-level non-negative stock constraint for all write paths. Apply this migration once in Supabase SQL Editor. Historical negative balances, if any, must be reviewed and corrected before validating the constraint.
