create table public.oidc_replays (
  jti text primary key,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  constraint oidc_replays_expires_after_created check (expires_at > created_at)
);

create index oidc_replays_expires_at_idx on public.oidc_replays (expires_at);

alter table public.oidc_replays enable row level security;

revoke all privileges on public.oidc_replays from public, anon, authenticated, service_role;

grant select, insert on public.oidc_replays to service_role;
