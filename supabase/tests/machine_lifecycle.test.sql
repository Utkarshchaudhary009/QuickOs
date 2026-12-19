create extension if not exists pgtap with schema extensions;

begin;

select plan(12);

insert into public.profiles (clerk_user_id) values ('lifecycle_a'), ('lifecycle_b');

select set_config('request.jwt.claims', '{"sub":"lifecycle_a"}', true);
set local role authenticated;

select throws_ok(
  $$select public.create_machine('lifecycle_a', 'from-auth')$$,
  42501,
  null,
  'authenticated cannot create machines'
);

select throws_ok(
  $$select public.transition_machine('00000000-0000-0000-0000-000000000000', 'lifecycle_a', 'starting', 'lifecycle_a')$$,
  42501,
  null,
  'authenticated cannot transition machines'
);

reset role;

set local role anon;

select throws_ok(
  $$select public.create_machine('lifecycle_a', 'from-anon')$$,
  42501,
  null,
  'anon cannot create machines'
);

reset role;

set local role service_role;

select lives_ok(
  $$select public.create_machine('lifecycle_a', 'from-service')$$,
  'service role can create machines'
);

select is(
  (select state from public.machines where name = 'from-service'),
  'pending',
  'created machine starts pending'
);

select is(
  (
    select actor
    from public.audit_logs
    where action = 'machine_created'
      and target = (select id::text from public.machines where name = 'from-service')
  ),
  'lifecycle_a',
  'creation audit records the owner as actor'
);

select lives_ok(
  $$select public.transition_machine(
      (select id from public.machines where name = 'from-service'),
      'lifecycle_a',
      'starting',
      'system:runner'
  )$$,
  'service role can transition machines'
);

select is(
  (select state from public.machines where name = 'from-service'),
  'starting',
  'transition updates state'
);

select throws_ok(
  $$select public.transition_machine(
      (select id from public.machines where name = 'from-service'),
      'lifecycle_b',
      'running',
      'system:runner'
  )$$,
  42501,
  null,
  'non-owner transition is rejected'
);

select lives_ok(
  $$select public.transition_machine(
      (select id from public.machines where name = 'from-service'),
      'lifecycle_a',
      'revoked',
      'system:runner'
  )$$,
  'service role can revoke machines'
);

select is(
  (select revoked_at is not null from public.machines where name = 'from-service'),
  true,
  'revoke stamps revoked_at'
);

select throws_ok(
  $$select public.transition_machine(
      (select id from public.machines where name = 'from-service'),
      'lifecycle_a',
      'starting',
      'system:runner'
  )$$,
  22023,
  null,
  'revoked machines cannot transition'
);

select * from finish();

rollback;
