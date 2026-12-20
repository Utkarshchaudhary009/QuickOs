create function public.issue_bootstrap_token(
  p_jti text,
  p_jti_expires_at timestamptz,
  p_repository text,
  p_workflow_ref text,
  p_token_hash text
)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_machine_ids uuid[];
  v_issued_at timestamptz := pg_catalog.now();
  v_expires_at timestamptz;
begin
  if p_jti is null or pg_catalog.length(p_jti) = 0 or pg_catalog.length(p_jti) > 512 then
    raise exception 'invalid jti' using errcode = '22023';
  end if;

  if p_repository is null
    or pg_catalog.length(p_repository) = 0
    or pg_catalog.length(p_repository) > 512 then
    raise exception 'invalid repository' using errcode = '22023';
  end if;

  if p_workflow_ref is null
    or pg_catalog.length(p_workflow_ref) = 0
    or pg_catalog.length(p_workflow_ref) > 512 then
    raise exception 'invalid workflow_ref' using errcode = '22023';
  end if;

  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'invalid token hash' using errcode = '22023';
  end if;

  if p_jti_expires_at is null or p_jti_expires_at <= v_issued_at then
    raise exception 'invalid jti expiry' using errcode = '22023';
  end if;

  select pg_catalog.array_agg(locked.id)
    into v_machine_ids
    from (
      select m.id
        from public.machines m
       where m.repo_full_name = p_repository
         and m.workflow_ref = p_workflow_ref
         and m.state <> 'revoked'
         and m.revoked_at is null
       order by m.id
         for update
    ) locked;

  if v_machine_ids is null or pg_catalog.array_length(v_machine_ids, 1) <> 1 then
    raise exception 'bootstrap machine unavailable' using errcode = 'P0002';
  end if;

  insert into public.oidc_replays (jti, expires_at)
  values (p_jti, p_jti_expires_at);

  v_expires_at := v_issued_at + interval '5 minutes';

  insert into public.machine_tokens (machine_id, token_hash, issued_at, expires_at)
  values (v_machine_ids[1], p_token_hash, v_issued_at, v_expires_at);

  return v_expires_at;
end;
$$;

revoke all on function public.issue_bootstrap_token(text, timestamptz, text, text, text) from public, anon, authenticated, service_role;

grant execute on function public.issue_bootstrap_token(text, timestamptz, text, text, text) to service_role;
