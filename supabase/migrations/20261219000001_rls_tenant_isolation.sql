alter table public.profiles enable row level security;
alter table public.machines enable row level security;
alter table public.audit_logs enable row level security;

create policy profiles_select_own
on public.profiles
for select
to authenticated
using (clerk_user_id = (select auth.jwt()->>'sub'));

create policy machines_select_own
on public.machines
for select
to authenticated
using (owner_id = (select auth.jwt()->>'sub'));

create policy audit_logs_select_own_or_owned_machine
on public.audit_logs
for select
to authenticated
using (
  actor = (select auth.jwt()->>'sub')
  or exists (
    select 1
    from public.machines m
    where m.id::text = audit_logs.target
      and m.owner_id = (select auth.jwt()->>'sub')
  )
);

revoke all privileges on public.profiles from anon, authenticated;
revoke all privileges on public.machines from anon, authenticated;
revoke all privileges on public.audit_logs from anon, authenticated;

grant select on public.profiles to anon, authenticated;
grant select on public.machines to anon, authenticated;
grant select on public.audit_logs to anon, authenticated;
