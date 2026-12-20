create extension if not exists pgtap with schema extensions;

begin;

select plan(23);

insert into public.profiles (clerk_user_id) values ('token_user');
insert into public.machines (id, owner_id, name)
values ('33333333-3333-4333-8333-333333333333', 'token_user', 'token-machine');

set local role service_role;

select lives_ok(
  $$insert into public.machine_tokens (machine_id, token_hash, expires_at)
    values ('33333333-3333-4333-8333-333333333333', 'hash-1', now() + interval '5 minutes')$$,
  'service_role can insert machine tokens'
);

select is(
  (select count(*) from public.machine_tokens where token_hash = 'hash-1'),
  1::bigint,
  'service_role can select machine tokens'
);

select lives_ok(
  $$update public.machine_tokens set last_used_at = now() where token_hash = 'hash-1'$$,
  'service_role can update machine tokens'
);

select throws_ok(
  $$insert into public.machine_tokens (machine_id, token_hash, expires_at)
    values ('33333333-3333-4333-8333-333333333333', 'hash-1', now() + interval '5 minutes')$$,
  23505,
  null,
  'duplicate token_hash is rejected'
);

select throws_ok(
  $$insert into public.machine_tokens (machine_id, token_hash, issued_at, expires_at)
    values ('33333333-3333-4333-8333-333333333333', 'hash-bad', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z')$$,
  23514,
  null,
  'expires_at must be after issued_at'
);

select throws_ok(
  $$insert into public.machine_tokens (machine_id, token_hash, issued_at, expires_at)
    values ('33333333-3333-4333-8333-333333333333', 'hash-too-long', '2026-01-01T00:00:00Z', '2026-01-01T00:05:00.001Z')$$,
  23514,
  null,
  'expires_at must be at most five minutes after issued_at'
);

select throws_ok(
  $$insert into public.machine_tokens (machine_id, token_hash, expires_at)
    values ('99999999-9999-4999-8999-999999999999', 'hash-fk', now() + interval '5 minutes')$$,
  23503,
  null,
  'machine_id must reference an existing machine'
);

select throws_ok(
  $$delete from public.machine_tokens where token_hash = 'hash-1'$$,
  42501,
  null,
  'service_role cannot delete machine tokens'
);

select throws_ok(
  $$truncate public.machine_tokens$$,
  42501,
  null,
  'service_role cannot truncate machine tokens'
);

reset role;
select set_config('request.jwt.claims', '{"sub":"token_user"}', true);
set local role authenticated;

select throws_ok(
  $$select count(*) from public.machine_tokens$$,
  42501,
  null,
  'authenticated cannot select machine tokens'
);

select throws_ok(
  $$insert into public.machine_tokens (machine_id, token_hash, expires_at)
    values ('33333333-3333-4333-8333-333333333333', 'hash-auth', now() + interval '5 minutes')$$,
  42501,
  null,
  'authenticated cannot insert machine tokens'
);

select throws_ok(
  $$update public.machine_tokens set revoked_at = now() where token_hash = 'hash-1'$$,
  42501,
  null,
  'authenticated cannot update machine tokens'
);

select throws_ok(
  $$delete from public.machine_tokens where token_hash = 'hash-1'$$,
  42501,
  null,
  'authenticated cannot delete machine tokens'
);

reset role;
select set_config('request.jwt.claims', '', true);
set local role anon;

select throws_ok(
  $$select count(*) from public.machine_tokens$$,
  42501,
  null,
  'anon cannot select machine tokens'
);

select throws_ok(
  $$insert into public.machine_tokens (machine_id, token_hash, expires_at)
    values ('33333333-3333-4333-8333-333333333333', 'hash-anon', now() + interval '5 minutes')$$,
  42501,
  null,
  'anon cannot insert machine tokens'
);

select throws_ok(
  $$update public.machine_tokens set revoked_at = now() where token_hash = 'hash-1'$$,
  42501,
  null,
  'anon cannot update machine tokens'
);

select throws_ok(
  $$delete from public.machine_tokens where token_hash = 'hash-1'$$,
  42501,
  null,
  'anon cannot delete machine tokens'
);

reset role;

select is(
  (select relrowsecurity from pg_class where oid = 'public.machine_tokens'::regclass),
  true,
  'row level security is enabled'
);

select is(
  (select count(*) from pg_policies where schemaname = 'public' and tablename = 'machine_tokens'),
  0::bigint,
  'no client policies exist'
);

select is(
  (
    select count(*)
    from pg_indexes
    where schemaname = 'public'
      and tablename = 'machine_tokens'
      and indexname = 'machine_tokens_machine_id_idx'
      and indexdef like '%(machine_id)%'
  ),
  1::bigint,
  'machine_id index exists'
);

select is(
  (
    select count(*)
    from pg_indexes
    where schemaname = 'public'
      and tablename = 'machine_tokens'
      and indexname = 'machine_tokens_expires_at_idx'
      and indexdef like '%(expires_at)%'
  ),
  1::bigint,
  'expires_at index exists'
);

set local role service_role;

select lives_ok(
  $$delete from public.machines where id = '33333333-3333-4333-8333-333333333333'$$,
  'service_role can delete a machine'
);

select is(
  (select count(*) from public.machine_tokens),
  0::bigint,
  'deleting a machine cascades to its tokens'
);

select * from finish();

rollback;
