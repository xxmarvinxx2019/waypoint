# Paddle gateway control

## What changed
- Added a platform-wide Paddle enable/disable control to **Admin → Plans & Pricing**.
- The setting is stored in Supabase, not in browser storage or an environment variable.
- The public Request Access page reads the setting before offering Paddle checkout.
- When Paddle is disabled, customers see only the existing manual payment options.
- Existing Paddle access requests and signed webhook fulfillment are intentionally not blocked by the switch. This prevents a toggle from stranding a customer who already started checkout.
- Every admin toggle is written to the platform audit log.

## Required deployment step
Apply `supabase/migrations/20261229_waypoint_paddle_gateway_control.sql` to the Supabase project before deploying the application changes.

The migration initializes Paddle as enabled to preserve the current checkout behavior. A platform administrator can then disable it from Admin → Plans & Pricing.

## Important scope note
This adds a global gateway switch. The existing checkout still uses the currently configured Paddle environment variables and fixed $19 USD checkout. Per-plan Paddle Price IDs and dynamic plan pricing are separate catalog work and are not changed by this switch.
