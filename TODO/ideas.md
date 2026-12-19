# TODO/ideas.md — vision and future ideas

> Unplanned bucket: vision, future ideas, and hard limits. Open only when the
> user explicitly asks for vision or future ideas. Planned work lives in
> `plan.md`; current task lives in `execute.md`.

## One-liner

QuickOS is a website + runner agent that turns a GitHub Actions runner into a
remote Linux machine in minutes: env vars/keys are stored once on the website
(never copied into every repo's secrets), the machine restores its saved state,
and you reach a terminal/IDE through a rotating, gated tunnel.

## The problem

Every new repo/runner means re-adding keys to GitHub Secrets and rebuilding the
whole environment. People keep `.env` files in Slack, duplicate secrets across
Actions/Codespaces/Dependabot stores, and lose setup work whenever a runner is
replaced.

## Runtime constraints to design around

- Ephemeral runtime workers: 6h job cap, wiped filesystem, no inbound ports.
- User-facing access is outbound-tunnel only: auth gate in front, loopback
  services, rotating tunnel URLs with stale/revoked states.
- Storage split: metadata in Postgres with RLS, durable files in object
  storage, code in Git, fast scratch on the runner.
- Keep runtime logic in a portable agent + HTTP APIs so the same product can
  run on managed boxes or a user's own VPS.

## Product shape

- **Website = control panel**, not the OS: accounts (Clerk), machines, env
  bundles, snapshots, tunnel status, audit.
- **Runner agent** = GitHub OIDC-authenticated bootstrap: get machine's env,
  restore snapshot, start interface + tunnel, publish URL, checkpoint,
  self-chain before 6h.
- **Interfaces to open from the website:** web terminal first (xterm.js /
  T3 Code / code-server), later full browser desktop (Selkies/KasmVNC), SSH
  instructions for power users.
- **Tunnel slots:** stable machine slot → rotating tunnel URL, with
  live/stale/revoked state and one-click revoke/rotate.

## Storage layers

| Layer | Holds | Notes |
|---|---|---|
| Supabase Postgres | accounts, machines, encrypted env bundles, tunnel pointers, quotas, audit | metadata only; RLS read-only, server mutations |
| R2 / S3 | home, workspace, caches as encrypted chunked snapshots | free egress on R2; restic 0.20.0 per-user prefix |
| Git | code + backup branch for uncommitted work (`work.patch`) | normal dev flow |
| Actions cache/artifacts | L1 caches / experiment only | cache 10 GB/repo, 7-day eviction; artifacts limited and repo-scoped |
| Runner SSD | scratch/builds | wiped every job |

## Future ideas / upgrades

1. **Provider shims (edge-injected secrets):** HTTP API calls to
   OpenAI/Anthropic/Stripe/GitHub go through a proxy holding the key, so the key
   never enters the machine; short-lived OIDC/App tokens for the rest.
2. **Bring-your-own box (BYO VPS):** same agent on a user's Hetzner/Fly box
   with an outbound relay instead of Quick Tunnel — no GitHub Actions in the
   runtime path, better trust and economics.
3. **Managed boxes / trial pool:** pooled managed boxes for the wow demo;
   later paid managed compute.
4. **Richer interfaces:** code-server/T3 one-click, desktop via Selkies or
   KasmVNC (heavy, later), mobile-friendly terminal.
5. **Prebuilt environments:** devcontainer/mise/devbox manifests → prebuilt OCI
   images or prewarmed caches for near-instant boot.
6. **Live workspace persistence:** JuiceFS/ZeroFS POSIX-on-object pilot with
   SQLite + Litestream metadata (only after snapshot MVP works; FUSE fragile on
   runners today).
7. **Teams:** shared encrypted env bundles, per-member grants, audit log, SSO.
8. **Portable SDK/CLI** and integrations with T3 Code, OpenCode, agents.
9. **Self-chain improvements:** overlap + watchdogs, generation/fencing tokens,
   handoff of tunnel without downtime.

## Inspirations

- Tubelens remote-t3 harness: self-chaining workflows, encrypted state caches,
  `tunnel-url` slot API, `work.patch` backup branch, watchdog.
- Coder envbuilder/Dev Container layers; DevPod prebuilds; GitPod warm pools;
  Daytona snapshots.
- restic/rclone/JuiceFS/Litestream for encrypted delta snapshots and
  POSIX-on-object.
- Infisical GitHub OIDC action, Vault JWT `bound_claims` for secret delivery.
- exe.dev (persistent boxes + edge-injected secrets), GitHub Codespaces,
  cloud sandboxes (E2B/Modal/Daytona) as infra primitives.

## Hard limits to remember

- 6h job hard kill, ephemeral filesystem, shared noisy public pool, queue
  spikes can break handoff timing.
- Snapshot restore time and egress dominate cold-start feel; checkpoint every
  15–20 min because kill is abrupt.
- Cache is 10 GB/repo and evicts after 7 idle days; artifacts have small free
  limit and 90-day default retention; neither is a per-user filesystem.
- Quick Tunnel: random host per boot, no SLA, 200 in-flight request cap, no
  SSE, public to URL holders.
- Policy risk: GitHub terms on remote desktop/provisioning; legal/trust risk
  if storing other people's production secrets.
