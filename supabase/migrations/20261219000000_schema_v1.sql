create table public.profiles (
  clerk_user_id text primary key,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.machines (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null references public.profiles (clerk_user_id) on delete cascade,
  name text not null,
  repo_full_name text null,
  workflow_ref text null,
  state text not null default 'pending' check (state in ('pending', 'starting', 'running', 'stopping', 'stopped', 'failed', 'revoked')),
  revoked_at timestamptz null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.audit_logs (
  id bigint generated always as identity primary key,
  actor text not null,
  action text not null,
  target text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index machines_owner_id_idx on public.machines (owner_id);
create index machines_repo_workflow_idx on public.machines (repo_full_name, workflow_ref);
create index audit_logs_created_at_idx on public.audit_logs (created_at);

create function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = pg_catalog.now();
  return new;
end;
$$;

create trigger profiles_set_updated_at
before update on public.profiles
for each row execute function public.set_updated_at();

create trigger machines_set_updated_at
before update on public.machines
for each row execute function public.set_updated_at();
