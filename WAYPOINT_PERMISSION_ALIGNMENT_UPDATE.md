# Waypoint Permission Alignment Update

## What this fixes
- Adds the supplier and purchasing permission catalogue entries if they are missing.
- Adds default supplier/purchasing permissions to existing Manager roles without deleting custom grants.
- Adds non-sensitive new module grants to existing Administrator roles.
- Changes supplier create/update API checks from `inventory.manage` to `suppliers.manage`.
- Aligns record-list API view checks with the same manage-implies-view behavior used by the sidebar for products, inventory, finance, customers, sales, and suppliers.
- Includes `products.view` and `inventory.view` in the standard Manager grants so their existing inventory module access can load its records.
- Changes purchase-order creation to `purchasing.manage`.
- Changes purchase receiving to the dedicated `purchasing.receive`.
- Aligns the sidebar's view implications with the same module permissions.
- Aligns the AI Assistant sidebar visibility with its page/API `automations.view OR reports.view` rule.
- Allows receiving-only and approval-capable roles to see purchasing notifications.
- Adds restrictive RLS policies for suppliers, purchase orders, purchase-order items, and purchase receipts.
- Keeps branch-scope restrictive policies intact.
- Does not grant `purchasing.approve` to Managers by default.
- Adds a server-side guard to the Purchasing page.

## Files changed
- `src/components/workspace/shell.tsx`
- `src/app/api/workspace/records/route.ts`
- `src/app/api/workspace/operations/route.ts`
- `src/app/dashboard/purchasing/page.tsx`
- `src/app/dashboard/roles/page.tsx`
- `supabase/migrations/20261229_waypoint_permission_catalog_alignment.sql`

## Apply order
The migration is designed to run after the existing RBAC, operations, and branch-scope migrations already present in this project. Apply it once in the Supabase SQL Editor.

## Important
The SQL uses the existing `public.permissions`, `public.role_permissions`, and `public.has_business_permission` schema from this project. Test first in a staging database if available. It preserves existing custom-role grants and only adds defaults to standard Manager and Administrator roles. Owners remain unrestricted.
