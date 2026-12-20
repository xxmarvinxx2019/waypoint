-- Waypoint scalable list-query indexes. Safe to apply incrementally.
-- Existing RLS policies remain the tenant security boundary; these indexes only
-- accelerate the common business-scoped filters and stable sort keys.
create index if not exists idx_products_business_created_id on public.products (business_id, created_at desc, id);
create index if not exists idx_products_business_status_name on public.products (business_id, status, name, id);
create index if not exists idx_customers_business_status_created_id on public.customers (business_id, status, created_at desc, id);
create index if not exists idx_suppliers_business_status_created_id on public.suppliers (business_id, status, created_at desc, id);
create index if not exists idx_expenses_business_status_date_id on public.expenses (business_id, status, expense_date desc, id);
create index if not exists idx_expenses_business_date_id on public.expenses (business_id, expense_date desc, id);
create index if not exists idx_sales_business_date_id on public.sales (business_id, transaction_date desc, id);
create index if not exists idx_sales_business_status_date_id on public.sales (business_id, status, transaction_date desc, id);
create index if not exists idx_inventory_business_updated_id on public.inventory_records (business_id, updated_at desc, id);
create index if not exists idx_purchase_orders_business_created_id on public.purchase_orders (business_id, created_at desc, id);
create index if not exists idx_adjustments_business_created_id on public.sale_adjustments (business_id, created_at desc, id);
create index if not exists idx_notifications_business_created_id on public.notifications (business_id, created_at desc, id);
create index if not exists idx_audit_logs_business_created_id on public.audit_logs (business_id, created_at desc, id);
