create extension if not exists pgtap with schema extensions;

begin;

select plan(56);

insert into public.profiles (clerk_user_id) values ('user_a'), ('user_b');

insert into public.machines (id, owner_id, name) values
  ('11111111-1111-1111-1111-111111111111', 'user_a', 'machine-a'),
  ('22222222-2222-2222-2222-222222222222', 'user_b', 'machine-b');

insert into public.audit_logs (actor, action, target) values
  ('user_a', 'user_a_action', null),
  ('user_b', 'user_b_action', null),
  ('machine:11111111-1111-1111-1111-111111111111', 'machine_started', '11111111-1111-1111-1111-111111111111');

select set_config('request.jwt.claims', '{"sub":"user_a"}', true);
set local role authenticated;

select is((select count(*) from public.profiles), 1::bigint, 'user_a sees one profile');
select results_eq(
  'select clerk_user_id from public.profiles order by clerk_user_id',
  $$values ('user_a')$$,
  'user_a sees only own profile'
);
select is((select count(*) from public.profiles where clerk_user_id = 'user_b'), 0::bigint, 'user_a sees zero cross-tenant profiles');
select is((select count(*) from public.machines), 1::bigint, 'user_a sees one machine');
select results_eq(
  'select id from public.machines order by id',
  $$values ('11111111-1111-1111-1111-111111111111'::uuid)$$,
  'user_a sees only own machine'
);
select is((select count(*) from public.machines where owner_id = 'user_b'), 0::bigint, 'user_a sees zero cross-tenant machines');
select is((select count(*) from public.audit_logs), 2::bigint, 'user_a sees two audit rows');
select results_eq(
  'select action from public.audit_logs order by action',
  $$values ('machine_started'), ('user_a_action')$$,
  'user_a sees own actor and owned-machine lifecycle audit rows'
);
select is((select count(*) from public.audit_logs where actor = 'user_b'), 0::bigint, 'user_a sees zero cross-tenant audit rows');

reset role;
select set_config('request.jwt.claims', '{"sub":"user_b"}', true);
set local role authenticated;

select is((select count(*) from public.profiles), 1::bigint, 'user_b sees one profile');
select results_eq(
  'select clerk_user_id from public.profiles order by clerk_user_id',
  $$values ('user_b')$$,
  'user_b sees only own profile'
);
select is((select count(*) from public.profiles where clerk_user_id = 'user_a'), 0::bigint, 'user_b sees zero cross-tenant profiles');
select is((select count(*) from public.machines), 1::bigint, 'user_b sees one machine');
select results_eq(
  'select id from public.machines order by id',
  $$values ('22222222-2222-2222-2222-222222222222'::uuid)$$,
  'user_b sees only own machine'
);
select is((select count(*) from public.machines where owner_id = 'user_a'), 0::bigint, 'user_b sees zero cross-tenant machines');
select is((select count(*) from public.audit_logs), 1::bigint, 'user_b sees one audit row');
select results_eq(
  'select action from public.audit_logs order by action',
  $$values ('user_b_action')$$,
  'user_b sees only own actor audit row'
);
select is((select count(*) from public.audit_logs where actor = 'user_a'), 0::bigint, 'user_b sees zero cross-tenant audit rows');

select throws_ok(
  $$insert into public.profiles (clerk_user_id) values ('user_c')$$,
  42501,
  null,
  'authenticated cannot insert profiles'
);
select throws_ok(
  $$update public.profiles set updated_at = now() where clerk_user_id = 'user_a'$$,
  42501,
  null,
  'authenticated cannot update profiles'
);
select throws_ok(
  $$delete from public.profiles where clerk_user_id = 'user_a'$$,
  42501,
  null,
  'authenticated cannot delete profiles'
);
select throws_ok(
  $$insert into public.machines (owner_id, name) values ('user_a', 'machine-c')$$,
  42501,
  null,
  'authenticated cannot insert machines'
);
select throws_ok(
  $$update public.machines set name = 'changed' where id = '11111111-1111-1111-1111-111111111111'$$,
  42501,
  null,
  'authenticated cannot update machines'
);
select throws_ok(
  $$delete from public.machines where id = '11111111-1111-1111-1111-111111111111'$$,
  42501,
  null,
  'authenticated cannot delete machines'
);
select throws_ok(
  $$insert into public.audit_logs (actor, action) values ('user_a', 'probe')$$,
  42501,
  null,
  'authenticated cannot insert audit_logs'
);
select throws_ok(
  $$update public.audit_logs set action = 'changed' where actor = 'user_a'$$,
  42501,
  null,
  'authenticated cannot update audit_logs'
);
select throws_ok(
  $$delete from public.audit_logs where actor = 'user_a'$$,
  42501,
  null,
  'authenticated cannot delete audit_logs'
);
select throws_ok(
  $$truncate public.profiles$$,
  42501,
  null,
  'authenticated cannot truncate profiles'
);
select throws_ok(
  $$truncate public.machines$$,
  42501,
  null,
  'authenticated cannot truncate machines'
);
select throws_ok(
  $$truncate public.audit_logs$$,
  42501,
  null,
  'authenticated cannot truncate audit_logs'
);

reset role;
select set_config('request.jwt.claims', '', true);
set local role anon;

select is((select count(*) from public.profiles), 0::bigint, 'anon sees zero profiles');
select is((select count(*) from public.machines), 0::bigint, 'anon sees zero machines');
select is((select count(*) from public.audit_logs), 0::bigint, 'anon sees zero audit rows');
select throws_ok(
  $$insert into public.profiles (clerk_user_id) values ('anon_user')$$,
  42501,
  null,
  'anon cannot insert profiles'
);
select throws_ok(
  $$update public.profiles set updated_at = now() where clerk_user_id = 'user_a'$$,
  42501,
  null,
  'anon cannot update profiles'
);
select throws_ok(
  $$delete from public.profiles where clerk_user_id = 'user_a'$$,
  42501,
  null,
  'anon cannot delete profiles'
);
select throws_ok(
  $$insert into public.machines (owner_id, name) values ('user_a', 'anon-machine')$$,
  42501,
  null,
  'anon cannot insert machines'
);
select throws_ok(
  $$update public.machines set name = 'changed' where id = '11111111-1111-1111-1111-111111111111'$$,
  42501,
  null,
  'anon cannot update machines'
);
select throws_ok(
  $$delete from public.machines where id = '11111111-1111-1111-1111-111111111111'$$,
  42501,
  null,
  'anon cannot delete machines'
);
select throws_ok(
  $$insert into public.audit_logs (actor, action) values ('anon', 'probe')$$,
  42501,
  null,
  'anon cannot insert audit_logs'
);
select throws_ok(
  $$update public.audit_logs set action = 'changed' where actor = 'user_a'$$,
  42501,
  null,
  'anon cannot update audit_logs'
);
select throws_ok(
  $$delete from public.audit_logs where actor = 'user_a'$$,
  42501,
  null,
  'anon cannot delete audit_logs'
);
select throws_ok(
  $$truncate public.profiles$$,
  42501,
  null,
  'anon cannot truncate profiles'
);
select throws_ok(
  $$truncate public.machines$$,
  42501,
  null,
  'anon cannot truncate machines'
);
select throws_ok(
  $$truncate public.audit_logs$$,
  42501,
  null,
  'anon cannot truncate audit_logs'
);

reset role;
set local role service_role;

select is((select count(*) from public.audit_logs), 3::bigint, 'service_role bypasses RLS and sees all audit rows');
select lives_ok(
  $$insert into public.profiles (clerk_user_id) values ('user_svc')$$,
  'service_role can insert profiles'
);
select lives_ok(
  $$update public.profiles set updated_at = now() where clerk_user_id = 'user_svc'$$,
  'service_role can update profiles'
);
select lives_ok(
  $$insert into public.machines (owner_id, name) values ('user_svc', 'machine-svc')$$,
  'service_role can insert machines'
);
select lives_ok(
  $$update public.machines set name = 'machine-svc-updated' where owner_id = 'user_svc'$$,
  'service_role can update machines'
);
select lives_ok(
  $$insert into public.audit_logs (actor, action) values ('user_svc', 'service_probe')$$,
  'service_role can insert audit_logs'
);
select lives_ok(
  $$update public.audit_logs set action = 'service_probe_updated' where action = 'service_probe'$$,
  'service_role can update audit_logs'
);
select lives_ok(
  $$delete from public.audit_logs where action = 'service_probe_updated'$$,
  'service_role can delete audit_logs'
);
select lives_ok(
  $$delete from public.machines where owner_id = 'user_svc'$$,
  'service_role can delete machines'
);
select lives_ok(
  $$delete from public.profiles where clerk_user_id = 'user_svc'$$,
  'service_role can delete profiles'
);
select is((select count(*) from public.audit_logs), 3::bigint, 'service_role still sees all three seeded audit rows');

select * from finish();
rollback;
