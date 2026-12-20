create table public.machine_tokens (
  id uuid primary key default gen_random_uuid(),
  machine_id uuid not null references public.machines (id) on delete cascade,
  token_hash text not null unique,
  issued_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz null,
  last_used_at timestamptz null,
  constraint machine_tokens_expires_after_issued check (expires_at > issued_at),
  constraint machine_tokens_max_lifetime check (expires_at <= issued_at + interval '5 minutes')
);

create index machine_tokens_machine_id_idx on public.machine_tokens (machine_id);
create index machine_tokens_expires_at_idx on public.machine_tokens (expires_at);

alter table public.machine_tokens enable row level security;

revoke all privileges on public.machine_tokens from public, anon, authenticated, service_role;

grant select, insert, update on public.machine_tokens to service_role;
