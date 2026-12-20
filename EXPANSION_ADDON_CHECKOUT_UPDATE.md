# Workspace expansion add-on checkout

The existing `/dashboard/expansion` experience now uses the same manual-payment checkout pattern as the public landing-page access request:

- Shows the selected staff/branch add-on and exact amount due.
- Loads active payment methods from the existing `payment_methods` table, which remains managed in `/admin/payment-methods`.
- Displays the selected method's configured account name, account number, instructions, and QR image from the existing `payment-qr` bucket.
- Collects the transaction reference, payment date, and receipt.
- Uploads the receipt to the existing private `payment-receipts` bucket under the signed-in user's folder.
- Creates a pending `business_expansion_addons` request; no entitlement is granted until the existing `/admin/expansion` approval workflow activates it.
- The admin expansion queue now provides a short-lived signed receipt link and shows the payment date, method, reference, requested quantities, and amount.

## Database migration

Apply `supabase/migrations/20261225_waypoint_expansion_checkout.sql` after `20261223_waypoint_expansion_entitlements.sql`. It adds `payment_method_id`, `payment_date`, and `receipt_storage_path` to the existing add-on table. It intentionally reuses the existing payment-method configuration, QR storage bucket, private receipt bucket, and owner-folder upload policy; it does not create duplicate payment settings.

## Existing behavior preserved

- Add-on package definitions and prices remain the existing server-side bundle definitions.
- The workspace Owner remains the only role allowed to purchase add-ons.
- An active subscription is required.
- Pending requests do not increase staff or branch capacity.
- Admin approval continues to activate capacity through the existing admin expansion workflow, with expiry aligned to the current subscription.
