# TODO/plan.md — planned work

> Planned bucket. Unplanned vision/future lives in `ideas.md`; current task
> lives in `execute.md`.
>
> Execute tasks in numeric order; each depends on the previous merged PR. One
> task = one small PR off up-to-date `main`; merge it before starting the next.
> No stacked or long-lived PRs.
>
> Every task follows the loop in `AGENTS.md`: direct verification → fresh
> read-only bug-hunt subagent (+ UI run/screenshot and `ui-ux-laws` review for
> UI) → tests for behavior changes → four gates → non-draft PR (problem/fix/
> `Verification:`) → babysit only checks/comments newer than the last push →
> fix real findings, dismiss false positives in writing → merge.
>
> **Checkboxes:** tick a task's checkbox in its own PR before merge, only
> after its verification/review/tests/gates pass and its PR is open and ready.
> Never tick future tasks. In that same PR, update `execute.md` to the next
> task entry; do not start it until the PR is merged.
>
> Local DB tasks use the Supabase CLI (Docker) and `psql`; run the CLI with
> `bunx supabase ...`.

## Phase overview

Milestone labels group tasks; they are not long-lived or stacked branches.
Each task ships as its own small PR off `main`, merged before the next.

| # | Phase | Milestone | Depends on | Exit gate |
|---|---|---|---|---|
| 1 | Control Plane Foundation | `control-plane` | — | G1 |
| 2 | OIDC Bootstrap API | `oidc-bootstrap` | P1 | G2 |
| 3 | Workflow Template & Repo Connect | `repo-workflow` | P2 | G3 |
| 4 | Secrets & Env Broker | `secrets-broker` | P2 | G4 |
| 5 | Runner Agent, Tunnel & Self-Chain | `runner-tunnel` | P3, P4 | G5 |
| 6 | Snapshots & Persistent State | `snapshots` | P5 | G6 |
| 7 | Dashboard UX & Open Flow | `dashboard-ux` | P1, P5, P6 | G7 |
| 8 | Hardening & Design-Partner Beta | `beta-hardening` | all | G8 |
| 9 | Portable Runtime Bridge (fallback) | `byo-runtime-bridge` | P5 | G9 |

## Gate detail

- **G1:** Clerk + Supabase schema/RLS/pgTAP green; 0 cross-tenant; client
  writes denied; machine state machine + kill switch.
- **G2:** bootstrap matrix passes for valid/expired/wrong-aud/wrong-repo/
  wrong-workflow/replay/concurrent replay/revoked/malformed; short-lived
  tokens only.
- **G3:** repo connect → workflow committed → dispatch → OIDC bootstrap 200;
  uninstall revokes immediately.
- **G4:** envelope crypto in place; no plaintext at rest/logs; audited reveal;
  env returned only to matching machine/repo/workflow.
- **G5:** Start → job boots → live tunnel on dashboard → gated Open works →
  overlap handoff → stop/revoke effective.
- **G6:** crash → restore latest complete snapshot; restore drill 10/10
  < 5 min; cache/artifacts vs R2+restic comparison written.
- **G7:** 5-user walkthrough passes; UI subagent review passes;
  empty/error/loading states; basic a11y + mobile.
- **G8:** security/abuse/rate-limit pass; drills pass; 2–5 design partners use
  it; go/no-go memo.
- **G9:** same flow on a non-Actions box with 80%+ reuse; Actions path can be
  disabled by one flag.

## Phase 1 — Control Plane Foundation (G1)

- [x] **1.1 Scaffold**
  - **Branch:** `feat/p1-01-scaffold`
  - **Build:** `package.json` with pinned Next 16.5.3, React 19.3.1,
    TypeScript 5.9.x, Tailwind 4.3.5, Biome 2.6.11; Node 24 runtime; scripts
    `dev`, `build`, `start`, `lint`, `typecheck`, `test`. Strict
    `tsconfig.json`; `next.config.ts`; `postcss.config.mjs`; `biome.json`;
    `src/app/{layout,page}.tsx`; `src/app/globals.css` with
    `@import "tailwindcss";`; one small pure module used by the page plus its
    `bun test` smoke test.
  - **Out of scope:** CI, Clerk, Supabase, database, real UI, deploy.
  - **Verify:** `bun install`; `bun run lint`, `bun run typecheck`, `bun test`,
    `bun run build`; `bun run dev` + `curl -fsS http://localhost:3000` returns
    200 and the scaffold heading.
  - **Tests/gates:** smoke test; all four gates.
  - **Done:** PR merged after the full `AGENTS.md` loop; checkbox ticked in
    the task PR before merge.

- [x] **1.2 CI on PRs**
  - **Branch:** `feat/p1-02-ci`
  - **Build:** `.github/workflows/ci.yml` on `pull_request` and `push` to
    `main`: Node 24 + Bun setup, `bun install --frozen-lockfile`,
    `bun run lint`, `bun run typecheck`, `bun test`, `bun run build`; cancel
    superseded runs. Pin the Bun version. No secrets.
  - **Out of scope:** deploy, Supabase/pgTAP jobs, previews, branch
    protection (repo setting; enable after the workflow is green if
    permissions allow).
  - **Verify:** the workflow runs on this PR; all jobs green; link the run.
  - **Tests/gates:** the workflow itself runs the four gates.
  - **Done:** PR merged after the full `AGENTS.md` loop; checkbox ticked in
    the task PR before merge.

- [x] **1.3 Supabase schema v1**
  - **Branch:** `feat/p1-03-schema`
  - **Build:** `supabase/config.toml` + one migration for only:
    - `profiles(clerk_user_id text pk, created_at timestamptz not null default
      now(), updated_at timestamptz not null default now())`.
    - `machines(id uuid pk default gen_random_uuid(), owner_id text not null
      references profiles(clerk_user_id) on delete cascade, name text not null,
      repo_full_name text null, workflow_ref text null, state text not null
      default 'pending' check (...), revoked_at timestamptz null, created_at
      timestamptz not null default now(), updated_at timestamptz not null
      default now())`.
    - `audit_logs(id bigint generated always as identity pk, actor text not
      null, action text not null, target text, metadata jsonb not null default
      '{}'::jsonb, created_at timestamptz not null default now())`.

    Indexes: `machines(owner_id)`, `machines(repo_full_name, workflow_ref)`,
    `audit_logs(created_at)`. `updated_at` trigger for profiles/machines.
    State values: `pending, starting, running, stopping, stopped, failed,
    revoked`.
  - **Out of scope:** RLS/policies/pgTAP, Clerk, app code, seeds,
    `env_bundles`, `snapshots`, `tunnels`, `quotas`.
  - **Verify:** `bunx supabase start`; `bunx supabase db reset`; `psql` `\d+`
    for the three tables shows columns, FKs, checks, indexes.
  - **Tests/gates:** migration applies from an empty DB; psql assertions; all
    four Bun gates stay green.
  - **Done:** PR merged after the full `AGENTS.md` loop; checkbox ticked in
    the task PR before merge.

- [x] **1.4 RLS + pgTAP tenant isolation**
  - **Branch:** `feat/p1-04-rls`
  - **Build:** Enable RLS on all three tables. Policies:
    - `profiles` select: `clerk_user_id = auth.jwt()->>'sub'`.
    - `machines` select: `owner_id = auth.jwt()->>'sub'` (owner_id references
      `profiles.clerk_user_id`).
    - `audit_logs` select: `actor = auth.jwt()->>'sub'` OR the row targets a
      machine owned by that `sub` (`target` = machine UUID text).
    - No insert/update/delete policies for `anon` or `authenticated`; grant
      `select` and revoke `insert/update/delete` from those roles. Service role
      keeps writes and bypasses RLS; the server uses it only after authz.

    Add `supabase/tests/tenant_isolation.test.sql`: 2 profiles, 2 machines,
    3 audit rows (own actor, other actor, owned-machine lifecycle actor);
    assert each user sees only their own plus owned-machine audit rows, 0
    cross-tenant; client insert/update/delete fails; service role can write.
    Enable the `pgtap` extension in the test setup and prove policies with
    synthetic `request.jwt.claims`; real Clerk session-token forwarding is out
    of scope until Clerk is wired.
  - **Out of scope:** Clerk wiring, app code, CI DB job, other tables.
  - **Verify:** `bunx supabase test db` green; show TAP output and `\dp`
    policies.
  - **Tests/gates:** pgTAP covers reads and denied writes; Bun gates stay
    green.
  - **Done:** PR merged after the full `AGENTS.md` loop; checkbox ticked in
    the task PR before merge.

- [x] **1.5 Clerk auth + lazy profile**
  - **Branch:** `feat/p1-05-clerk`
  - **Build:** `@clerk/nextjs@7.15.3`; `@supabase/supabase-js@2.120.1` +
    `@supabase/ssr@0.12.7`; `ClerkProvider`; `clerkMiddleware` with protected
    `/app(.*)`; server `requireUser()`; lazy `ensureProfile()` upsert on first
    protected request using a server-only service-role client. Add a
    names-only `.env.example` (Clerk + Supabase) and document it. Read server
    env lazily so builds need no real secrets; add non-secret dummy values to
    CI only if the build requires them.
  - **Out of scope:** Clerk webhooks/deletion (revisit in hardening), machine
    UI/CRUD, dashboard.
  - **Verify:** signed-out `/app` redirects to sign-in; signed-in `/app` shows
    the user id; `profiles` row exists and is not duplicated on reload.
    Screenshot both states.
  - **Tests/gates:** unit test `ensureProfile()` idempotency with a mocked
    Supabase client; all four gates. UI subagent runs/screenshots and reviews
    against `ui-ux-laws` (cite law IDs), even for the placeholder.
  - **Done:** PR merged after the full loop, including UI review; checkbox
    ticked in the task PR before merge.

- [x] **1.6 Machine lifecycle + audit**
  - **Branch:** `feat/p1-06-lifecycle`
  - **Build:** Domain module `src/lib/machines/lifecycle.ts` and server service
    `src/lib/machines/service.ts`. States: `pending, starting, running,
    stopping, stopped, failed, revoked`. Allowed:
    - `pending → starting`
    - `starting → running | failed`
    - `running → stopping | failed`
    - `stopping → stopped | failed`
    - any non-revoked → `revoked` (kill switch)
    - `revoked` → none (terminal)

    Add a DB function (`security definer`, fixed `search_path`) that locks the
    row, validates the transition, rejects revoked/unknown transitions,
    updates `state`/`revoked_at`, and inserts `audit_logs` (`actor` = Clerk
    `sub` for user actions; `machine:<id>` or `system:<name>` for server
    actions; `target` = machine UUID text for machine lifecycle audits).
    Grant execute to `service_role` only. Service enforces owner
    authz before using the service role, and creating a machine inserts
    `pending` plus an audit row.
  - **Out of scope:** UI, API routes, real start/stop, timers, runner, retry/
    restart transitions from `failed`/`stopped` (add with the runner flow).
  - **Verify:** table-driven unit tests for every allowed/denied transition;
    local DB integration test proves state + audit row, invalid transition
    rejected, revoke from each non-revoked state, and no transition after
    revoke.
  - **Tests/gates:** unit + DB integration; all four gates.
  - **Done:** PR merged after the full `AGENTS.md` loop; checkbox ticked in
    the task PR before merge.

- [x] **1.7 Minimal protected machine UI**
  - **Branch:** `feat/p1-07-machine-ui`
  - **Build:** Protected `/app` page: machine list (name, state, revoked flag,
    timestamps), create form (name only), revoke kill switch. Server actions
    call the lifecycle service after owner authz. Loading, empty, error, and
    mobile states; keyboard/focus, labels, contrast, touch targets. No
    dashboard polish.
  - **Out of scope:** repo/workflow binding, env bundles, snapshots, tunnels,
    quotas, real start/stop, dashboard styling.
  - **Verify:** run the app; screenshot loading, empty, error, populated, and
    mobile states; create and revoke a machine; confirm state and audit row.
    Fresh UI subagent runs/screenshots and reviews against `ui-ux-laws`; fix
    reproduced findings, dismiss false positives in writing.
  - **Tests/gates:** server-action authz (non-owner denied), create/revoke
    behavior, state rendering; all four gates.
  - **Done:** PR merged after the full loop, including UI review; checkbox
    ticked in the task PR before merge.

- [x] **1.8 G1 verification**
  - **Branch:** `feat/p1-08-g1`
  - **Build:** No product code. Run the G1 checklist, record commands/output/
    screenshots in the PR body, and update `execute.md` to Task 2.1.
  - **Out of scope:** new features or refactors.
  - **Verify:** pgTAP 0 cross-tenant + client writes denied; Clerk signed-out/
    in; create/revoke; revoked blocks transitions; audit rows; all gates.
  - **Tests/gates:** `bun run lint`, `bun run typecheck`, `bun test`,
    `bun run build`, `bunx supabase test db`.
  - **Done:** PR merged after the full loop; G1 met; checkbox ticked in the
    task PR before merge; `execute.md` points to 2.1.

## Phase 2 — OIDC Bootstrap API (G2)

- [x] **2.1 OIDC replay table**
  - **Branch:** `feat/p2-01-replay-table`
  - **Build:** Migration for `oidc_replays(jti text pk, expires_at timestamptz
    not null, created_at timestamptz not null default now(), check
    (expires_at > created_at))`; index on `expires_at`; enable RLS, no client
    policies, revoke `anon`/`authenticated`, grant `service_role`.
  - **Out of scope:** cleanup job, route, token issuance.
  - **Verify:** `bunx supabase db reset`; pgTAP proves service-role insert
    works, duplicate `jti` fails, client select/insert denied.
  - **Tests/gates:** pgTAP; Bun gates stay green.
  - **Done:** PR merged after the full `AGENTS.md` loop; checkbox ticked in
    the task PR before merge.

- [x] **2.2 Short-lived machine tokens**
  - **Branch:** `feat/p2-02-machine-tokens`
  - **Build:** Migration for `machine_tokens(id uuid pk default
    gen_random_uuid(), machine_id uuid not null references machines(id) on
    delete cascade, token_hash text not null unique, issued_at timestamptz not
    null default now(), expires_at timestamptz not null, revoked_at timestamptz
    null, last_used_at timestamptz null, check (expires_at > issued_at))`;
    indexes; RLS service-role only. Module
    `src/lib/tokens/bootstrap-token.ts`: 32-byte random opaque token, SHA-256
    hash stored, 5-minute TTL, verify checks hash + expiry + token revoke +
    machine revoke, per-token revoke. No long-lived tokens.
  - **Out of scope:** OIDC verifier, route, cleanup job.
  - **Verify:** unit tests for issue/hash/verify/expiry/revoke/machine-revoked/
    wrong-token; pgTAP service-role only.
  - **Tests/gates:** unit + pgTAP; all four gates.
  - **Done:** PR merged after the full `AGENTS.md` loop; checkbox ticked in
    the task PR before merge.

- [x] **2.3 GitHub OIDC verifier**
  - **Branch:** `feat/p2-03-oidc-verifier`
  - **Build:** Add `jose`. `src/lib/oidc/github-oidc.ts`: cached JWKS from
    `https://token.actions.githubusercontent.com/.well-known/jwks` (TTL + `kid`
    lookup, one refetch on unknown kid); verify RS256, `iss`, `aud` from
    `QUICKOS_OIDC_AUDIENCE` (default `quickos-bootstrap`), `exp`, `nbf`, `iat`
    with small leeway; check `repository` and `workflow_ref` exact match and
    `sub` prefix `repo:<repository>:` or immutable
    `repo:<owner>@<owner_id>/<repo>@<repo_id>:` against
    `repository_owner_id`/`repository_id`. Return typed claims (`jti`,
    `repository`, `workflow_ref`, `sub`, `exp`). Typed errors; never log the
    token.
  - **Out of scope:** route, DB, UI.
  - **Verify:** unit tests with fixture keys/JWKS: valid, expired, `nbf`/`iat`
    future, wrong `iss`/`aud`/repo/workflow/sub, unknown `kid`, bad signature,
    malformed, missing claims.
  - **Tests/gates:** `bun test`; all four gates.
  - **Done:** PR merged after the full `AGENTS.md` loop; checkbox ticked in
    the task PR before merge.

- [x] **2.4 POST /api/bootstrap**
  - **Branch:** `feat/p2-04-bootstrap-route`
  - **Build:** `src/app/api/bootstrap/route.ts`, Node runtime, POST only. Keep
    it outside Clerk-protected matchers; it uses GitHub OIDC only. Bearer
    GitHub OIDC JWT only; missing/malformed/multiple auth → generic 401.
    Reject bodies over 1 KiB. Verify with 2.3; require exactly one non-revoked
    machine matching `repo_full_name` + `workflow_ref` (0 or >1 → 401);
    atomically record `jti` and issue a hashed 5-minute token via a
    service-role-only DB function (`issue_bootstrap_token`, `security definer`,
    fixed `search_path`) that re-checks the machine is not revoked; unique
    `jti` violation → 401. Return
    `{ token, expires_at }` with `Cache-Control: no-store`; never log tokens
    or JWTs. Rate limiting is out.
  - **Out of scope:** UI, env broker, rate limiting, live workflow.
  - **Verify:** route tests with mocked verifier/DB; manual curl matrix; logs
    show no token. Valid → 200; expired/wrong aud/repo/workflow/replay/
    revoked/malformed → 401.
  - **Tests/gates:** route tests for the matrix; all four gates.
  - **Done:** PR merged after the full `AGENTS.md` loop; checkbox ticked in
    the task PR before merge.

- [x] **2.5 Replay race + full G2 matrix**
  - **Branch:** `feat/p2-05-g2-matrix`
  - **Build:** Integration test that fires 10 concurrent requests with the
    same `jti` against the route/DB and asserts exactly one 200, the rest 401,
    and one token row. Automate the full G2 matrix in one test file/script.
  - **Out of scope:** live GitHub OIDC token, deploy.
  - **Verify:** run the matrix; show the concurrent result and full pass/fail
    table.
  - **Tests/gates:** integration tests; all four gates.
  - **Done:** PR merged after the full `AGENTS.md` loop; checkbox ticked in
    the task PR before merge.

- [x] **2.6 G2 verification + live proof**
  - **Branch:** `feat/p2-06-g2`
  - **Build:** Run the full matrix and a live check: bind a machine to a
    scratch repo/workflow you control via SQL/service role (no binding UI
    yet), run a `workflow_dispatch` job that requests
    `audience: quickos-bootstrap`, POST the token to a preview deployment or
    local tunnel, and capture 200; replay the same token for 401. Fix the
    verifier to accept GitHub's immutable `sub` format exposed by the live
    token. If preview/live credentials are unavailable, stop and ask; do not
    mark G2 green. Record evidence in the PR body and update `execute.md` to
    Phase 3 planning.
  - **Out of scope:** Phase 3 repo connect, workflow template, env broker.
  - **Verify:** matrix green; live 200 for the bound repo/workflow; replay 401;
    wrong repo/workflow 401.
  - **Tests/gates:** all four gates + matrix + live evidence.
  - **Done:** PR merged after the full loop; G2 met; checkbox ticked in the
    task PR before merge. Next: plan Phase 3.

## Phase 3+

Not planned in detail here yet. Before starting a phase, add its task
checklist under a new heading in this file using the same task shape (branch,
build, out of scope, verification, tests/gates, done) and the phase/gate
overview above. Each phase is planned only after the previous phase's exit
gate is met.

## Stack (locked once scaffolded)

Next.js 16.5.3 · React 19.3.1 · TypeScript 5.9.x · Tailwind 4.3.5 ·
Clerk `@clerk/nextjs` 7.15.3 · Supabase JS 2.120.1 + SSR 0.12.7 · Biome 2.6.11 ·
cloudflared 2026.12.2 · code-server 4.151.0 · restic 0.20.0 · Node 24 runtime ·
Bun (Next.js, `bun test`).

Gates once the app exists: `bun run lint`, `bun run typecheck`, `bun test`,
`bun run build`.
