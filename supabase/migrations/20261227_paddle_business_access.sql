-- Paddle one-time Waypoint Business Access checkout.
-- Keeps the existing GCash/Maya/bank-transfer workflow intact.
begin;

alter table public.access_requests
  add column if not exists payment_provider text not null default 'manual',
  add column if not exists paddle_price_id text,
  add column if not exists paddle_transaction_id text;

alter table public.access_requests
  alter column payment_method_id drop not null,
  alter column transaction_reference drop not null,
  alter column payment_date drop not null,
  alter column receipt_storage_path drop not null;

alter table public.access_requests
  drop constraint if exists access_requests_amount_check,
  drop constraint if exists access_requests_currency_code_check,
  drop constraint if exists access_requests_status_check;

alter table public.access_requests
  add constraint access_requests_amount_check
    check (
      (payment_provider = 'manual' and amount = 990 and currency_code = 'PHP')
      or
      (payment_provider = 'paddle' and amount = 19 and currency_code = 'USD')
    ),
  add constraint access_requests_currency_code_check
    check (currency_code in ('PHP', 'USD')),
  add constraint access_requests_status_check
    check (status in ('awaiting_payment','pending','approved','rejected','account_issued'));

alter table public.access_requests
  drop constraint if exists access_requests_payment_provider_check,
  add constraint access_requests_payment_provider_check
    check (payment_provider in ('manual','paddle'));

create unique index if not exists access_requests_paddle_transaction_unique
  on public.access_requests(paddle_transaction_id)
  where paddle_transaction_id is not null;

create index if not exists access_requests_provider_status_created
  on public.access_requests(payment_provider,status,created_at desc);

-- Public Paddle submissions may only create an awaiting-payment request for the
-- configured $19 USD base access. They cannot approve or activate an account.
drop policy if exists access_requests_public_submit on public.access_requests;
create policy access_requests_public_submit
  on public.access_requests
  for insert
  to anon, authenticated
  with check (
    (
      payment_provider = 'manual'
      and status = 'pending'
      and amount = 990
      and currency_code = 'PHP'
      and payment_method_id is not null
      and transaction_reference is not null
      and receipt_storage_path is not null
    )
    or
    (
      payment_provider = 'paddle'
      and status = 'awaiting_payment'
      and amount = 19
      and currency_code = 'USD'
      and payment_method_id is null
      and transaction_reference is null
      and payment_date is null
      and receipt_storage_path is null
      and paddle_price_id is not null
    )
  );

-- Webhook event ledger. No browser role can read or write this table.
create table if not exists public.paddle_webhook_events (
  event_id text primary key,
  event_type text not null,
  transaction_id text,
  processing_status text not null default 'processing'
    check (processing_status in ('processing','processed')),
  received_at timestamptz not null default now(),
  processed_at timestamptz
);

alter table public.paddle_webhook_events enable row level security;
revoke all on public.paddle_webhook_events from anon, authenticated;
grant all on public.paddle_webhook_events to service_role;

commit;
