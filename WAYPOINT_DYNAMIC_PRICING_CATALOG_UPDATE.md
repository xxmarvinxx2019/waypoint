# Waypoint dynamic subscription catalog

## What changed
- Admin → Plans & Pricing now manages purchase availability, public visibility, featured status, display order, currency, price, billing period, access days, manual-payment availability, Paddle availability, and the Paddle Price ID per plan.
- The platform-wide Paddle switch remains as a master control. Paddle checkout is offered only when the global switch and the selected plan's Paddle switch are both enabled and a Price ID is configured.
- The public pricing section loads published/active plans from the Supabase catalog. The Request Access page loads the same catalog, allows plan selection, and displays the selected plan's configured price and access duration.
- Manual and Paddle access requests are created through a server endpoint. The server reads the plan price/currency and rejects disabled or unpublished plans; it does not trust browser-submitted amounts.
- Paddle webhook verification now checks the Price ID, currency, and amount captured on the access request rather than relying on a hardcoded `$19` environment value.
- Provisioning uses the exact plan attached to the access request and the plan's `limits.access_days`. Legacy requests without a plan ID fall back to the historical Early Access plan (renamed Waypoint Essentials by the migration).
- Existing subscriptions and historical access requests are retained. Existing plan rows are published if active so they remain available after migration.

## Required deployment step
Apply `supabase/migrations/20261230_waypoint_dynamic_subscription_catalog.sql` after the existing migrations, then deploy the application.

## Admin setup
1. Open Admin → Plans & Pricing.
2. Set each plan's price, currency, billing period, access days and visibility/purchase status.
3. Enable manual payments if the plan should accept GCash/Maya/bank transfers.
4. To accept Paddle for a plan, enter its Paddle Price ID and enable Paddle for that plan.
5. Enable the global Paddle gateway switch. If either the global or plan-level switch is off, Paddle will not appear for new checkouts.

## Environment
Paddle still requires `NEXT_PUBLIC_PADDLE_CLIENT_TOKEN`, `NEXT_PUBLIC_PADDLE_ENV`, and server-side `PADDLE_WEBHOOK_SECRET`. The server also requires `SUPABASE_SECRET_KEY` or `SUPABASE_SERVICE_ROLE_KEY`. `NEXT_PUBLIC_PADDLE_PRICE_ID` is no longer used by the public checkout or webhook flow.

## Verification notes
Changed TypeScript/TSX files passed TypeScript transpile/syntax diagnostics. A full project typecheck and production build were not completed because dependency installation timed out in this environment. Apply the migration in a staging Supabase project and run a sandbox Paddle transaction before production rollout.
