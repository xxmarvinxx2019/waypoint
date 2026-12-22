# Paddle payment notification and live status fix

This update fixes two gaps in the Paddle payment workflow:

1. A verified Paddle access request now creates a durable `payment_verified` platform-admin notification when its status changes from `awaiting_payment` to `approved`.
2. The `/admin/payments` page subscribes to Supabase Realtime updates for `access_requests` and reloads the currently selected status tab when a request changes.

The migration also backfills notifications for Paddle requests that are already `approved` or `account_issued` and have a Paddle transaction ID. The existing `platform_admin_notifications` insert trigger broadcasts these notifications through the existing private admin notification channel.

## Apply the database migration

Run the complete SQL file below in the Supabase SQL Editor for the Waypoint project:

`supabase/migrations/20261222_paddle_admin_payment_notifications.sql`

The migration is idempotent for the notification backfill and trigger setup. It also adds `public.access_requests` to the `supabase_realtime` publication if it is not already included.

## Deploy the application

Deploy the updated project after applying the migration. No new environment variables are required.

## Expected verification

1. Open `/admin/payments` as a platform administrator.
2. Open the Admin notifications panel. The already-approved Paddle request should appear as **Paddle payment verified** after the migration backfill.
3. Open the **Awaiting Payment** tab. A Paddle request that is approved by the webhook should disappear from that tab automatically.
4. Open the **Approved** tab. The same request should appear and show the existing account-provisioning action.
5. Provision the account only after reviewing the approved request, using the existing **Create account & activate 12 months** action.

This update does not automatically create customer accounts. Payment verification and account provisioning remain separate steps.

## Build verification note

The source changes were inspected, but a local Next.js build could not be completed in this environment because dependency installation (`npm ci`) timed out and the `next` executable was unavailable. Run `npm ci` and `npm run build` in the project environment before deploying.
