-- Barcode support for product catalog. Existing products remain valid with NULL barcode.
alter table public.products add column if not exists barcode text;
create unique index if not exists products_business_barcode_unique on public.products(business_id, barcode) where barcode is not null and length(trim(barcode)) > 0;
create index if not exists products_business_barcode_lookup on public.products(business_id, barcode) where barcode is not null;
