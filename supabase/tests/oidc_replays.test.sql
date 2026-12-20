create extension if not exists pgtap with schema extensions;

begin;

select plan(13);

set local role service_role;

select lives_ok(
  $$insert into public.oidc_replays (jti, expires_at) values ('replay-1', now() + interval '5 minutes')$$,
  'service_role can insert replays'
);

select is(
  (select count(*) from public.oidc_replays where jti = 'replay-1'),
  1::bigint,
  'service_role can select replays'
);

select throws_ok(
  $$insert into public.oidc_replays (jti, expires_at) values ('replay-1', now() + interval '5 minutes')$$,
  23505,
  null,
  'duplicate jti is rejected'
);

select throws_ok(
  $$insert into public.oidc_replays (jti, expires_at, created_at) values ('replay-bad', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z')$$,
  23514,
  null,
  'expires_at must be after created_at'
);

select throws_ok(
  $$update public.oidc_replays set expires_at = expires_at + interval '1 minute' where jti = 'replay-1'$$,
  42501,
  null,
  'service_role cannot update replays'
);

select throws_ok(
  $$delete from public.oidc_replays where jti = 'replay-1'$$,
  42501,
  null,
  'service_role cannot delete replays'
);

reset role;
select set_config('request.jwt.claims', '{"sub":"oidc_user"}', true);
set local role authenticated;

select throws_ok(
  $$select count(*) from public.oidc_replays$$,
  42501,
  null,
  'authenticated cannot select replays'
);

select throws_ok(
  $$insert into public.oidc_replays (jti, expires_at) values ('replay-auth', now() + interval '5 minutes')$$,
  42501,
  null,
  'authenticated cannot insert replays'
);

reset role;
select set_config('request.jwt.claims', '', true);
set local role anon;

select throws_ok(
  $$select count(*) from public.oidc_replays$$,
  42501,
  null,
  'anon cannot select replays'
);

select throws_ok(
  $$insert into public.oidc_replays (jti, expires_at) values ('replay-anon', now() + interval '5 minutes')$$,
  42501,
  null,
  'anon cannot insert replays'
);

reset role;

select is(
  (select relrowsecurity from pg_class where oid = 'public.oidc_replays'::regclass),
  true,
  'row level security is enabled'
);

select is(
  (select count(*) from pg_policies where schemaname = 'public' and tablename = 'oidc_replays'),
  0::bigint,
  'no client policies exist'
);

select is(
  (
    select count(*)
    from pg_indexes
    where schemaname = 'public'
      and tablename = 'oidc_replays'
      and indexname = 'oidc_replays_expires_at_idx'
      and indexdef like '%(expires_at)%'
  ),
  1::bigint,
  'expires_at index exists'
);

select * from finish();

rollback;
