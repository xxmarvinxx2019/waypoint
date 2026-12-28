-- Allow workspace memberships to be deactivated without deleting membership history.
-- Preserve every status already allowed by the existing database constraint.
do $$
declare
  v_definition text;
  v_updated_definition text;
begin
  select pg_get_constraintdef(c.oid)
    into v_definition
  from pg_constraint c
  where c.conrelid = 'public.business_memberships'::regclass
    and c.conname = 'business_memberships_status_check'
    and c.contype = 'c';

  if v_definition is null then
    raise exception 'Could not find business_memberships_status_check on public.business_memberships';
  end if;

  if position('inactive' in lower(v_definition)) > 0 then
    return;
  end if;

  -- PostgreSQL commonly renders text checks as status = ANY (ARRAY[...]).
  if position('ARRAY[' in v_definition) > 0 then
    v_updated_definition := replace(
      v_definition,
      'ARRAY[',
      'ARRAY[''inactive''::text, '
    );
  elsif v_definition ~* 'status[[:space:]]+in[[:space:]]*\(' then
    v_updated_definition := regexp_replace(
      v_definition,
      '(status[[:space:]]+IN[[:space:]]*\()',
      E'\\1''inactive'', ',
      'i'
    );
  else
    raise exception 'Unrecognized membership status constraint definition: %', v_definition;
  end if;

  execute 'alter table public.business_memberships drop constraint business_memberships_status_check';
  execute format(
    'alter table public.business_memberships add constraint business_memberships_status_check %s',
    v_updated_definition
  );
end
$$;
