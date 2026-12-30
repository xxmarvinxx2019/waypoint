-- Platform-wide Paddle availability control.
-- Disabling Paddle affects new checkout sessions only; existing requests and
-- signed webhook fulfillment remain valid so customers are not stranded.
begin;

create table if not exists public.payment_gateway_settings (
  id boolean primary key default true check (id = true),
  paddle_enabled boolean not null default true,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id)
);

insert into public.payment_gateway_settings (id, paddle_enabled)
values (true, true)
on conflict (id) do nothing;

alter table public.payment_gateway_settings enable row level security;
revoke all on public.payment_gateway_settings from anon, authenticated;
grant select, insert, update on public.payment_gateway_settings to service_role;

create or replace function public.public_get_payment_gateway_settings()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object('paddle_enabled', coalesce((
    select paddle_enabled from public.payment_gateway_settings where id = true
  ), false));
$$;

create or replace function public.admin_get_payment_gateway_settings()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_platform_admin() then
    raise exception 'Platform administrator access required';
  end if;
  return public.public_get_payment_gateway_settings();
end;
$$;

create or replace function public.admin_set_paddle_enabled(p_enabled boolean)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_platform_admin() then
    raise exception 'Platform administrator access required';
  end if;
  insert into public.payment_gateway_settings (id, paddle_enabled, updated_at, updated_by)
  values (true, p_enabled, now(), auth.uid())
  on conflict (id) do update
    set paddle_enabled = excluded.paddle_enabled,
        updated_at = now(),
        updated_by = auth.uid();
  insert into public.audit_logs(actor_user_id, action, entity_type, entity_id, metadata)
  values (auth.uid(), 'payment_gateway.paddle_toggled', 'payment_gateway', null,
          jsonb_build_object('paddle_enabled', p_enabled));
  return jsonb_build_object('paddle_enabled', p_enabled);
end;
$$;

grant execute on function public.public_get_payment_gateway_settings() to anon, authenticated;
grant execute on function public.admin_get_payment_gateway_settings() to authenticated;
grant execute on function public.admin_set_paddle_enabled(boolean) to authenticated;

commit;
