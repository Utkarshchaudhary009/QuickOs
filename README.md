# QuickOS

QuickOS turns a hosted Linux runtime into a ready-to-use development machine in
minutes. Users store environment variables, keys, and workspace snapshots once
in the control plane; every machine boots with the same setup and is reachable
through an authenticated browser tunnel.

## Product shape

- **Control plane:** accounts (Clerk), machines, encrypted env bundles,
  snapshots, tunnel status, quotas, and audit logs (Supabase Postgres + RLS).
- **Runtime agent:** authenticates via GitHub OIDC, restores the machine's
  environment and state, starts the chosen interface, and publishes its tunnel
  through a gated endpoint.
- **User interfaces:** browser terminal / code-server first, then richer
  desktop and BYO-VPS runtimes.

## Stack

Next.js 16.5.3 · React 19.3.1 · TypeScript 5.9 · Tailwind 4.3.5 ·
Clerk 7.15.3 · Supabase 2.120.1 / SSR 0.12.7 · Biome 2.6.11 · Node 24.

## Current status

Phase 1 — Control Plane Foundation ([TODO/execute.md](TODO/execute.md)).
The production scaffold, CI, auth, schema/RLS, and machine lifecycle are next.

## Engineering standards

- Deterministic controls first: strict types, lint boundaries, tests, and CI.
- Small pull requests with green required checks; no direct pushes to `main`.
- No secrets in the repository; `.env.example` documents required variables.
- Code comments only for non-obvious constraints.

## Docs

- [TODO/execute.md](TODO/execute.md) — current milestone, checklist, roadmap.
- [TODO/ideas.md](TODO/ideas.md) — product vision and future ideas.
