create extension if not exists pgtap with schema extensions;

begin;

select plan(22);

insert into public.profiles (clerk_user_id) values ('bootstrap_user');

insert into public.machines (id, owner_id, name, repo_full_name, workflow_ref)
values
  (
    '44444444-4444-4444-8444-444444444444',
    'bootstrap_user',
    'ok',
    'octo/ok',
    'octo/ok/.github/workflows/bootstrap.yml@refs/heads/main'
  ),
  (
    '55555555-5555-4555-8555-555555555555',
    'bootstrap_user',
    'revoked',
    'octo/revoked',
    'octo/revoked/.github/workflows/bootstrap.yml@refs/heads/main'
  ),
  (
    '66666666-6666-4666-8666-666666666666',
    'bootstrap_user',
    'dup-a',
    'octo/dup',
    'octo/dup/.github/workflows/bootstrap.yml@refs/heads/main'
  ),
  (
    '77777777-7777-4777-8777-777777777777',
    'bootstrap_user',
    'dup-b',
    'octo/dup',
    'octo/dup/.github/workflows/bootstrap.yml@refs/heads/main'
  ),
  (
    '88888888-8888-4888-8888-888888888888',
    'bootstrap_user',
    'partial',
    'octo/partial',
    'octo/partial/.github/workflows/bootstrap.yml@refs/heads/main'
  );

update public.machines
   set state = 'revoked', revoked_at = now()
 where id = '55555555-5555-4555-8555-555555555555';

update public.machines
   set revoked_at = now()
 where id = '88888888-8888-4888-8888-888888888888';

set local role service_role;

select lives_ok(
  $$select public.issue_bootstrap_token(
      'jti-ok',
      now() + interval '5 minutes',
      'octo/ok',
      'octo/ok/.github/workflows/bootstrap.yml@refs/heads/main',
      repeat('a', 64)
    )$$,
  'service_role can issue a bootstrap token'
);

select is(
  (select count(*) from public.oidc_replays where jti = 'jti-ok'),
  1::bigint,
  'jti is recorded in oidc_replays'
);

select is(
  (
    select count(*)
      from public.machine_tokens
     where machine_id = '44444444-4444-4444-8444-444444444444'
       and token_hash = repeat('a', 64)
  ),
  1::bigint,
  'token is stored for the matched machine'
);

select is(
  (
    select expires_at - issued_at
      from public.machine_tokens
     where token_hash = repeat('a', 64)
  ),
  interval '5 minutes',
  'issued token lifetime is five minutes'
);

select throws_ok(
  $$select public.issue_bootstrap_token(
      'jti-ok',
      now() + interval '5 minutes',
      'octo/ok',
      'octo/ok/.github/workflows/bootstrap.yml@refs/heads/main',
      repeat('b', 64)
    )$$,
  23505,
  null,
  'replayed jti is rejected'
);

select is(
  (select count(*) from public.machine_tokens where token_hash = repeat('b', 64)),
  0::bigint,
  'replayed request does not issue a second token'
);

select throws_ok(
  $$select public.issue_bootstrap_token(
      'jti-revoked',
      now() + interval '5 minutes',
      'octo/revoked',
      'octo/revoked/.github/workflows/bootstrap.yml@refs/heads/main',
      repeat('c', 64)
    )$$,
  'P0002',
  null,
  'revoked machine cannot issue a token'
);

select is(
  (select count(*) from public.oidc_replays where jti = 'jti-revoked'),
  0::bigint,
  'failed machine lookup does not record the jti'
);

select throws_ok(
  $$select public.issue_bootstrap_token(
      'jti-unknown',
      now() + interval '5 minutes',
      'octo/unknown',
      'octo/unknown/.github/workflows/bootstrap.yml@refs/heads/main',
      repeat('d', 64)
    )$$,
  'P0002',
  null,
  'unknown repository cannot issue a token'
);

select throws_ok(
  $$select public.issue_bootstrap_token(
      'jti-wrong-workflow',
      now() + interval '5 minutes',
      'octo/ok',
      'octo/ok/.github/workflows/other.yml@refs/heads/main',
      repeat('e', 64)
    )$$,
  'P0002',
  null,
  'matching repository with mismatched workflow_ref cannot issue a token'
);

select throws_ok(
  $$select public.issue_bootstrap_token(
      'jti-ambig',
      now() + interval '5 minutes',
      'octo/dup',
      'octo/dup/.github/workflows/bootstrap.yml@refs/heads/main',
      repeat('e', 64)
    )$$,
  'P0002',
  null,
  'multiple matching machines cannot issue a token'
);

select is(
  (select count(*) from public.oidc_replays where jti = 'jti-ambig'),
  0::bigint,
  'ambiguous machine lookup does not record the jti'
);

select throws_ok(
  $$select public.issue_bootstrap_token(
      'jti-bad-hash',
      now() + interval '5 minutes',
      'octo/ok',
      'octo/ok/.github/workflows/bootstrap.yml@refs/heads/main',
      'not-a-hash'
    )$$,
  22023,
  null,
  'invalid token hash is rejected'
);

select throws_ok(
  $$select public.issue_bootstrap_token(
      '',
      now() + interval '5 minutes',
      'octo/ok',
      'octo/ok/.github/workflows/bootstrap.yml@refs/heads/main',
      repeat('f', 64)
    )$$,
  22023,
  null,
  'empty jti is rejected'
);

select throws_ok(
  $$select public.issue_bootstrap_token(
      'jti-expired',
      now() - interval '1 minute',
      'octo/ok',
      'octo/ok/.github/workflows/bootstrap.yml@refs/heads/main',
      repeat('f', 64)
    )$$,
  22023,
  null,
  'expired jti expiry is rejected'
);

select throws_ok(
  $$select public.issue_bootstrap_token(
      'jti-partial',
      now() + interval '5 minutes',
      'octo/partial',
      'octo/partial/.github/workflows/bootstrap.yml@refs/heads/main',
      repeat('f', 64)
    )$$,
  'P0002',
  null,
  'machine with revoked_at set cannot issue a token'
);

reset role;

select set_config('request.jwt.claims', '{"sub":"bootstrap_user"}', true);

set local role anon;

select throws_ok(
  $$select public.issue_bootstrap_token(
      'jti-anon',
      now() + interval '5 minutes',
      'octo/ok',
      'octo/ok/.github/workflows/bootstrap.yml@refs/heads/main',
      repeat('f', 64)
    )$$,
  42501,
  null,
  'anon cannot execute the bootstrap function'
);

reset role;

set local role authenticated;

select throws_ok(
  $$select public.issue_bootstrap_token(
      'jti-auth',
      now() + interval '5 minutes',
      'octo/ok',
      'octo/ok/.github/workflows/bootstrap.yml@refs/heads/main',
      repeat('f', 64)
    )$$,
  42501,
  null,
  'authenticated cannot execute the bootstrap function'
);

reset role;

select ok(
  pg_catalog.has_function_privilege(
    'service_role',
    'public.issue_bootstrap_token(text, timestamptz, text, text, text)',
    'execute'
  ),
  'service_role has execute privilege on the bootstrap function'
);

select ok(
  not pg_catalog.has_function_privilege(
    'anon',
    'public.issue_bootstrap_token(text, timestamptz, text, text, text)',
    'execute'
  ),
  'anon lacks execute privilege on the bootstrap function'
);

select ok(
  (
    select p.prosecdef
      from pg_catalog.pg_proc p
      join pg_catalog.pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname = 'issue_bootstrap_token'
  ),
  'bootstrap function is security definer'
);

select is(
  (
    select p.proconfig
      from pg_catalog.pg_proc p
      join pg_catalog.pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname = 'issue_bootstrap_token'
  ),
  array['search_path=""']::text[],
  'bootstrap function has a fixed empty search path'
);

select * from finish();

rollback;
