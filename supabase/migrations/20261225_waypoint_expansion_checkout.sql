-- Extend existing workspace expansion purchases to use the platform's
-- centrally configured payment methods and private payment-receipts bucket.
-- Apply after 20261223_waypoint_expansion_entitlements.sql.

begin;

alter table public.business_expansion_addons
  add column if not exists payment_method_id uuid references public.payment_methods(id),
  add column if not exists payment_date date,
  add column if not exists receipt_storage_path text;

create index if not exists business_expansion_addons_payment_method_idx
  on public.business_expansion_addons(payment_method_id);

comment on column public.business_expansion_addons.payment_method_id is
  'The centrally configured Waypoint payment method selected for this add-on purchase.';
comment on column public.business_expansion_addons.payment_date is
  'Date the customer says the add-on payment was made.';
comment on column public.business_expansion_addons.receipt_storage_path is
  'Private object path in the payment-receipts storage bucket; visible to platform administrators only.';

-- The private payment-receipts bucket and authenticated owner-folder upload
-- policy are created by 20261210_waypoint_launch_access.sql. This migration
-- deliberately reuses those existing settings and does not create duplicates.

commit;
