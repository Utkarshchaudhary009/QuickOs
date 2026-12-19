# TODO/execute.md — nearest milestone & current work

> Check this file first. Only work on the current milestone until its exit gate
> passes. Mark checkboxes only after verifying.

## Current milestone — Phase 1: Control Plane Foundation

- **Branch:** `feat/control-plane-auth` (via PR with required checks)
- **Status:** Not started. Experimental spike code and branches were removed;
  the repo is ready for the production foundation.
- **Goal:** production-grade accounts, tenant isolation, and machine lifecycle
  authority before any runtime or tunnel work.

### Checklist

- [ ] Scaffold the app stack: Next.js 16.5.3, React 19.3.1, TypeScript 5.9
      (strict), Tailwind 4.3.5, Biome 2.6.11, Node 24.
- [ ] CI (`ci.yml`) on pull requests: lint, typecheck, unit tests, build;
      require green checks on `main` before merge.
- [ ] Root `AGENTS.md` and contributor workflow: deterministic checks first
      (types, lint rules, tests, CI), small PRs, minimal prose, no comments
      unless explaining non-obvious constraints.
- [ ] Clerk authentication (Core 3 patterns) with protected routes and server
      helpers; no auth logic in client-only state.
- [ ] Supabase schema + migrations: users/profiles, machines, env bundles,
      snapshots, tunnels, audit logs, quotas; RLS via `auth.jwt() ->> 'sub'`.
- [ ] pgTAP RLS tests proving 0 cross-tenant reads/writes; server-side
      mutations only; no service-role key in the browser.
- [ ] Machine state machine (`stopped → starting → running → stopping → error`)
      and kill switch, covered by unit tests.
- [ ] `.env.example` and setup docs for Clerk + Supabase credentials.
- [ ] Product README with architecture, local development, and security model.

### Exit gate G1

- CI lint, typecheck, test, and build green on the PR.
- Clerk + Supabase wiring works with test credentials.
- RLS + pgTAP tests prove tenant isolation.
- Machine state machine and kill switch tested.
- No plaintext secrets in repo, client bundle, or logs.

## Engineering standards

- Make the easy path the correct path with deterministic controls: strict
  types, lint boundaries, tests, and CI before adding rules prose.
- Fix recurring agent failure modes with a lint rule, architecture change, or
  test rather than bloating instructions.
- Keep changes small, reviewable, and verified; never merge with red checks.
- Do not commit secrets or real credentials; `.env.example` only.
- No code comments unless they explain a non-obvious why.

## Roadmap

| # | Phase | Branch | Depends on | Exit gate |
|---|---|---|---|---|
| 1 | Control Plane Foundation | `feat/control-plane-auth` | — | G1 |
| 2 | OIDC Bootstrap API | `feat/oidc-bootstrap` | P1 | G2 |
| 3 | Workflow Template & Repo Connect | `feat/repo-workflow` | P2 | G3 |
| 4 | Secrets & Env Broker | `feat/secrets-broker` | P2 | G4 |
| 5 | Runner Agent, Tunnel & Self-Chain | `feat/runner-tunnel` | P3, P4 | G5 |
| 6 | Snapshots & Persistent State | `feat/snapshots` | P5 | G6 |
| 7 | Dashboard UX & Open Flow | `feat/dashboard-ux` | P1, P5, P6 | G7 |
| 8 | Hardening & Design-Partner Beta | `feat/beta-hardening` | all | G8 |
| 9 | Portable Runtime Bridge (fallback) | `feat/byo-runtime-bridge` | P5 | G9 |

### Gate detail

- **G1:** Clerk + Supabase schema/RLS/pgTAP green; 0 cross-tenant; machine
  state machine + kill switch.
- **G2:** bootstrap verification tests pass for valid/expired/wrong-aud/
  wrong-repo/wrong-workflow/replayed JWT; short-lived tokens only.
- **G3:** repo connect → workflow committed → dispatch → OIDC bootstrap 200;
  uninstall revokes immediately.
- **G4:** envelope crypto in place; no plaintext at rest/logs; audited reveal;
  env returned only to matching machine/repo/workflow.
- **G5:** Start → job boots → live tunnel on dashboard → gated Open works →
  overlap handoff → stop/revoke effective.
- **G6:** crash → restore latest complete snapshot; restore drill 10/10
  < 5 min; cache/artifacts vs R2+restic comparison written.
- **G7:** 5-user walkthrough passes; empty/error/loading states; basic a11y +
  mobile.
- **G8:** security/abuse/rate-limit pass; drills pass; 2–5 design partners use
  it; go/no-go memo.
- **G9:** same flow on a non-Actions box with 80%+ reuse; Actions path can be
  disabled by one flag.

## Stack (locked once scaffolded)

Next.js 16.5.3 · React 19.3.1 · TypeScript 5.9.x · Tailwind 4.3.5 ·
Clerk `@clerk/nextjs` 7.15.3 · Supabase JS 2.120.1 + SSR 0.12.7 · Biome 2.6.11 ·
cloudflared 2026.12.2 · code-server 4.151.0 · restic 0.20.0 · Node 24.

Gates once app exists: `npm run lint`, `npm run typecheck`, `npm test`,
`npm run build`.
