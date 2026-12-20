# Waypoint server-side pagination update

## Included in this update
- Workspace record API now uses Supabase exact counts and database `.range()` pagination, with bounded page sizes (10–100), server-side search for customer/supplier/expense records, deterministic secondary ordering, and status filtering.
- Customer, expense, and supplier directory UI now requests pages from the server, debounces search, displays total counts, and provides page-size and previous/next controls.
- Workspace operations API now supports server-side pagination, exact counts, status filtering, search, and stable ordering for purchase orders, sales-for-adjustment, and adjustment history.
- Added incremental indexes for common business-scoped list queries.
- Existing platform admin ManagementTable already uses paginated Supabase RPCs and remains unchanged.

## Important scope note
This is not yet a complete all-screen rollout. Inventory's current page still receives a bounded server-rendered product/stock collection; POS still has bounded product/customer/recent-sale selectors; purchasing and returns/refunds APIs now support pagination but their current UI components still need page controls wired in. Other dashboard analytics are aggregate queries and should remain aggregates rather than be paginated. This update deliberately does not claim those remaining screens are complete.

## Migration
Run `supabase/migrations/20261216_waypoint_scalable_pagination_indexes.sql` in Supabase SQL Editor. It adds indexes only. Do not rerun the original schema setup.

## Verification
ZIP integrity checked. A full Next.js build and live Supabase query test were not run in this environment.
