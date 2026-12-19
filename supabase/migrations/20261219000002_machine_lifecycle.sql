create function public.create_machine(p_owner_id text, p_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if p_owner_id is null or pg_catalog.btrim(p_owner_id) = '' then
    raise exception 'owner id is required' using errcode = '22023';
  end if;

  if p_name is null or pg_catalog.btrim(p_name) = '' then
    raise exception 'machine name is required' using errcode = '22023';
  end if;

  insert into public.machines (owner_id, name, state)
  values (p_owner_id, pg_catalog.btrim(p_name), 'pending')
  returning id into v_id;

  insert into public.audit_logs (actor, action, target, metadata)
  values (
    p_owner_id,
    'machine_created',
    v_id::text,
    pg_catalog.jsonb_build_object('state', 'pending')
  );

  return v_id;
end;
$$;

create function public.transition_machine(
  p_machine_id uuid,
  p_owner_id text,
  p_to text,
  p_actor text
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_machine public.machines%rowtype;
  v_from text;
  v_allowed boolean;
begin
  if p_machine_id is null
    or p_owner_id is null
    or pg_catalog.btrim(p_owner_id) = ''
    or p_actor is null
    or pg_catalog.btrim(p_actor) = '' then
    raise exception 'machine id, owner id, and actor are required' using errcode = '22023';
  end if;

  if p_to is null
    or p_to not in ('pending', 'starting', 'running', 'stopping', 'stopped', 'failed', 'revoked') then
    raise exception 'unknown machine state %', p_to using errcode = '22023';
  end if;

  select *
  into v_machine
  from public.machines
  where id = p_machine_id
  for update;

  if not found then
    raise exception 'machine not found' using errcode = 'P0002';
  end if;

  if v_machine.owner_id <> p_owner_id then
    raise exception 'machine is not owned by caller' using errcode = '42501';
  end if;

  v_from := v_machine.state;

  v_allowed := case
    when v_from = 'pending' then p_to in ('starting', 'revoked')
    when v_from = 'starting' then p_to in ('running', 'failed', 'revoked')
    when v_from = 'running' then p_to in ('stopping', 'failed', 'revoked')
    when v_from = 'stopping' then p_to in ('stopped', 'failed', 'revoked')
    when v_from = 'stopped' then p_to = 'revoked'
    when v_from = 'failed' then p_to = 'revoked'
    else false
  end;

  if not v_allowed then
    raise exception 'invalid transition from % to %', v_from, p_to using errcode = '22023';
  end if;

  update public.machines
  set
    state = p_to,
    revoked_at = case
      when p_to = 'revoked' then pg_catalog.now()
      else v_machine.revoked_at
    end
  where id = p_machine_id;

  insert into public.audit_logs (actor, action, target, metadata)
  values (
    p_actor,
    'machine_' || p_to,
    p_machine_id::text,
    pg_catalog.jsonb_build_object('from', v_from, 'to', p_to)
  );

  return p_to;
end;
$$;

revoke all on function public.create_machine(text, text) from public, anon, authenticated;
revoke all on function public.transition_machine(uuid, text, text, text) from public, anon, authenticated;

grant execute on function public.create_machine(text, text) to service_role;
grant execute on function public.transition_machine(uuid, text, text, text) to service_role;
