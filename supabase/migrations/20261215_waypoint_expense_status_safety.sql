-- Ensure expense rows have a stable active/archived state for the workspace list.
-- Safe to run on workspaces where the column already exists.
alter table public.expenses
  add column if not exists status text not null default 'active';

alter table public.expenses
  add column if not exists updated_at timestamptz not null default now();

create index if not exists idx_expenses_business_status_date
  on public.expenses (business_id, status, expense_date desc);
