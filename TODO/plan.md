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

## Phase 3 — Workflow Template & Repo Connect (G3)

Locked choices: GitHub App auth; direct commit of
`.github/workflows/quickos.yml` to the default branch, never overwriting a
conflicting file; uninstall/repo removal revokes machines + tokens;
`bootstrap_url` dispatch input; minimal repo UI on `/app/machines/[id]`; live
App + repo + public URL ready for 3.7.

- [ ] **3.1 GitHub App + install-state schema**
  - **Branch:** `feat/p3-01-github-app-schema`
  - **Build:** Migration for:
    - `github_installations(installation_id bigint pk, account_id bigint not
      null, account_login text not null, repository_selection text not null
      check (repository_selection in ('all', 'selected')), installed_at
      timestamptz not null default now(), deleted_at timestamptz null,
      created_at timestamptz not null default now(), updated_at timestamptz
      not null default now())` with an `updated_at` trigger.
    - `github_installation_grants(installation_id bigint not null references
      github_installations(installation_id) on delete cascade, owner_id text
      not null references profiles(clerk_user_id) on delete cascade,
      created_at timestamptz not null default now(), primary key
      (installation_id, owner_id))`.
    - `github_install_states(state_hash text primary key check (state_hash ~
      '^[0-9a-f]{64}$'), owner_id text not null references
      profiles(clerk_user_id) on delete cascade, machine_id uuid not null
      references machines(id) on delete cascade, installation_id bigint null
      references github_installations(installation_id) on delete set null,
      expires_at timestamptz not null, consumed_at timestamptz null,
      created_at timestamptz not null default now(), check (expires_at >
      created_at))`; indexes on `expires_at` and `machine_id`.
    - Add `github_installation_id bigint null references
      github_installations(installation_id)` to `machines`; check
      `(repo_full_name is null) = (workflow_ref is null)` and
      `(repo_full_name is null) = (github_installation_id is null)`.
    - Partial unique index on `machines(repo_full_name, workflow_ref)` where
      `revoked_at is null and repo_full_name is not null`, blocking two active
      machines from sharing a repo/workflow while allowing reuse after revoke.

    Enable RLS on new tables; revoke from `public`/`anon`/`authenticated`;
    grant service-role access only. Add pgTAP assertions for all-or-none
    bindings, active duplicate rejection, revoked reuse, state expiry/format,
    and denied client access. Update existing
    `supabase/tests/issue_bootstrap_token.test.sql` to seed a
    `github_installations` fixture row for bound machines and adjust its
    duplicate-active-machine setup to satisfy the new partial unique index.
  - **Out of scope:** GitHub client calls, state-consumption RPC, services,
    routes, UI.
  - **Verify:** `bunx supabase db reset`; psql `\d+` shows columns, checks,
    FKs, indexes; pgTAP fails on each bad row and passes the valid matrix.
  - **Tests/gates:** pgTAP; Bun gates stay green.
  - **Done:** PR merged after the full `AGENTS.md` loop; checkbox ticked in the
    task PR before merge.

- [ ] **3.2 GitHub App API client**
  - **Branch:** `feat/p3-02-github-client`
  - **Build:** `src/lib/github/client.ts` using `jose` + injected `fetch` (no
    new SDK). Lazy env for `GITHUB_APP_CLIENT_ID`,
    `GITHUB_APP_PRIVATE_KEY`; add them to names-only `.env.example`. App JWT:
    RS256, `iss` = client ID, short expiry, cached safely. Headers:
    `Accept: application/vnd.github+json`,
    `X-GitHub-Api-Version: 2026-03-10`, `User-Agent: QuickOS` (verify the
    current version in GitHub docs before coding). Functions: installation
    token creation with least permissions (`contents: write`,
    `workflows: write`, `actions: write`, `metadata: read`);
    `getInstallation`, `getRepository` (default branch/archived), `getFile`
    (404→null, strip base64 newlines), `putFile` (create; include `sha` when
    updating), and `dispatchWorkflow` (parse `200` run details,
    `html_url`/`run_url`; tolerate `204`). Typed config/API errors; never log
    private key, App JWT, or installation tokens.
  - **Out of scope:** DB, workflow template, repo services, webhook, UI.
  - **Verify:** fixture RSA key + fake fetch tests prove JWT claims/headers,
    base64 newline decode, create-vs-update `sha`, dispatch URL capture,
    404→null, and typed errors without secrets in logs.
  - **Tests/gates:** unit tests; all four gates.
  - **Done:** PR merged after the full loop; checkbox ticked in the task PR
    before merge.

- [ ] **3.3 Workflow template + repo-connect/dispatch service**
  - **Branch:** `feat/p3-03-repo-connect`
  - **Build:** `src/lib/github/workflow-template.ts`: canonical
    `.github/workflows/quickos.yml` triggered by `workflow_dispatch` with
    required string input `bootstrap_url`; permissions `contents: read` and
    `id-token: write`; a step requests an OIDC token with audience
    `quickos-bootstrap`, POSTs it to `bootstrap_url`, fails unless `200`, and
    never prints the bootstrap token. Pass the input through `env:` (no direct
    `${{ inputs.* }}` in shell). Validate `bootstrap_url` as an absolute
    `https` URL with no credentials. Migration
    `bind_machine_repo(p_machine_id, p_owner_id, p_installation_id,
    p_repo_full_name, p_workflow_ref, p_actor)`: service-role-only, security
    definer, fixed search path; checks owner, installed+granted installation,
    non-revoked machine with no differing binding; updates all binding columns
    together and inserts audit `machine_repo_bound`; unique violation maps to
    `repo_already_bound`. Service `src/lib/github/repo-service.ts`:
    owner-scoped machine read; fetch repo metadata/default branch; derive
    `workflow_ref` as
    `<owner>/<repo>/.github/workflows/quickos.yml@refs/heads/<default_branch>`;
    read existing file: missing → create on default branch, identical →
    continue, different → `workflow_conflict` with no overwrite; then atomic
    bind. Dispatch validates the URL, reloads the bound machine, dispatches on
    the default-branch ref with `{ bootstrap_url }`, captures the run URL, and
    audits `machine_workflow_dispatched`.
  - **Out of scope:** install/setup/OAuth routes, webhook revocation, UI, live
    GitHub run.
  - **Verify:** unit tests for template injection safety, URL validation,
    create/identical/conflict paths, ref derivation, dispatch parsing; DB
    integration proves bind + duplicate active rejection + audit.
  - **Tests/gates:** unit + DB integration; all four gates.
  - **Done:** PR merged after the full loop; checkbox ticked in the task PR
    before merge.

- [ ] **3.4 GitHub App install/setup + connect actions**
  - **Branch:** `feat/p3-04-github-install`
  - **Build:** Add names-only env `GITHUB_APP_SLUG`,
    `GITHUB_APP_CLIENT_SECRET`, `QUICKOS_PUBLIC_URL` to `.env.example`.
    `src/lib/github/install.ts` hashed 32-byte state, 10-minute expiry;
    `GET /api/github/install` requires a Clerk user + owned non-revoked
    machine, inserts `github_install_states`, and redirects to
    `https://github.com/apps/<slug>/installations/new` with `state`.
    `GET /api/github/setup` validates `installation_id`,
    `setup_action=install`, and state; fetches installation metadata with the
    App JWT, upserts `github_installations` (no grant yet), and stages
    `installation_id` on the unconsumed state; then redirects through GitHub
    App user OAuth (`GITHUB_APP_CLIENT_ID`,
    `GITHUB_APP_CLIENT_SECRET`) to confirm the signed-in GitHub user can
    access the installation (`GET /user/installations`). On the OAuth callback,
    atomically consume the state by owner/machine/expiry/single-use and insert
    `github_installation_grants`; reject reused, expired, wrong-owner, or
    unverifiable setups and redirect errors back to the machine page. Never
    persist user access tokens. Connect actions call install +
    repo-connect/dispatch services and map `repo_already_bound`,
    `workflow_conflict`, `invalid_bootstrap_url`, `not_installed`,
    `unauthorized`, and `not_found` to plain errors.
  - **Out of scope:** webhook revocation, UI components, live credentials.
  - **Verify:** unit tests for state hashing/expiry/single-use/OAuth
    verification and error mapping; DB integration proves atomic state
    consumption, grants, and rejected replays/wrong owner.
  - **Tests/gates:** unit + DB integration; all four gates.
  - **Done:** PR merged after the full loop; checkbox ticked in the task PR
    before merge.

- [ ] **3.5 GitHub webhook revocation**
  - **Branch:** `feat/p3-05-github-webhook`
  - **Build:** Add names-only env `GITHUB_WEBHOOK_SECRET`.
    `src/lib/github/webhook.ts`: read raw body with a 1 MiB stream limit;
    require `X-GitHub-Event` and `X-Hub-Signature-256: sha256=<hex>`; verify
    HMAC-SHA256 over raw bytes with `timingSafeEqual`; reject invalid
    signatures before JSON parse. Route `POST /api/github/webhook` (Node
    runtime; signature only; exclude from Clerk matchers in `src/proxy.ts` and
    cover in `src/proxy.test.ts`): `ping` → 200; `installation.deleted` →
    `revoke_github_installation`; `installation_repositories.removed` →
    `revoke_github_repositories`; other events/actions → 200 ignored;
    malformed payload → 400; DB failure → 500 so GitHub retries. Migrations
    add service-role-only, security-definer, fixed-search-path functions that
    lock matching non-revoked machines, set `state = 'revoked'` and
    `revoked_at = now()` (and mark the installation deleted on uninstall),
    revoke their `machine_tokens`, and insert one audit row per changed
    machine with reason metadata; repeated deliveries are no-ops. Rename,
    transfer, suspend, and reinstall are explicitly out of scope and do not
    revoke. Log only delivery id/event/outcome, never payload or secrets.
  - **Out of scope:** rename/transfer/suspend/reinstall handling, runner/tunnel,
    UI.
  - **Verify:** unit tests for valid/invalid/missing/wrong-length signatures,
    body limit, and event mapping; route tests; DB integration proves
    uninstall + repo removal revoke machines/tokens, leave other machines
    untouched, and replay idempotently; manual signed curl returns 200 and
    replay is a no-op.
  - **Tests/gates:** unit + route + DB integration; all four gates.
  - **Done:** PR merged after the full loop; checkbox ticked in the task PR
    before merge.

- [ ] **3.6 Machine detail page UI**
  - **Branch:** `feat/p3-06-machine-detail-ui`
  - **Build:** `src/app/app/machines/[id]/page.tsx` (URL
    `/app/machines/[id]`) with Next 16 `await params` (re-read the Next docs in
    `node_modules/next/dist/docs/` before coding), UUID validation, and an
    owner-scoped machine detail service; `notFound()`
    for invalid/unowned ids. Link machine names from the `/app` list. Shows
    machine name/state/revoked status, installation status, linked repo +
    `workflow_ref`, connect form (repo `owner/name`, bootstrap URL prefilled
    from `${QUICKOS_PUBLIC_URL}/api/bootstrap`), install button when no grant,
    and dispatch button when bound; revoked machines are read-only. Provide
    loading, empty/unconnected, error, pending, and mobile states with
    accessible labels, focus, contrast, 44px targets, and plain error copy.
    Server actions live in `src/app/app/machines/[id]/actions.ts` with authz,
    `revalidatePath`, and `unstable_rethrow` for redirects; add wrappers for
    `useActionState`.
  - **Out of scope:** dashboard polish, repo picker/list, snapshots, tunnels,
    env broker.
  - **Verify:** run the app; screenshot loading, unconnected, error,
    connected, dispatched, revoked, and mobile states; reconnect conflict
    shows no overwrite; a fresh UI subagent runs/screenshots and reviews with
    `ui-ux-laws`, citing law IDs; fix reproduced findings and dismiss false
    positives in writing.
  - **Tests/gates:** component/action tests for authz, UUID/notFound, state
    rendering, error mapping; all four gates including UI review.
  - **Done:** PR merged after the full loop; checkbox ticked in the task PR
    before merge.

- [ ] **3.7 G3 matrix + live proof**
  - **Branch:** `feat/p3-07-g3`
  - **Build:** Automate the G3 matrix: connect → workflow
    committed/identical/conflict; duplicate active binding rejected; dispatch
    captures run URL; OIDC bootstrap 200 for the bound repo/workflow;
    replay/wrong repo/wrong workflow/revoked/uninstalled 401; invalid/replayed
    state rejected; invalid webhook signature rejected; uninstall/repo removal
    revokes machines + tokens immediately and idempotently. Live proof with a
    real GitHub App (Contents: write, Workflows: write, Actions: write,
    Metadata: read; subscribed `installation` + `installation_repositories`;
    setup + webhook URLs on the public URL), scratch repo, public HTTPS URL,
    and env/DB configured. Run through the UI: install/connect the scratch
    repo, verify the commit on the default branch, dispatch the smoke
    workflow, capture the run URL and job log showing bootstrap 200, confirm
    token/replay rules, exercise uninstall/repo-removal revocation live, and
    observe the reinstall installation ID. If live resources or credentials
    are unavailable, stop and ask; do not mark G3 green. Record commands, run
    URL, status output, and screenshots in the PR body; update `execute.md` to
    Phase 4.
  - **Out of scope:** Phase 4 env broker, Phase 5 runner/tunnel.
  - **Verify:** automated matrix green; live 200 in the run log; replay 401;
    uninstall/repo removal revoke immediately; reinstall ID observed.
  - **Tests/gates:** matrix + all four gates + live evidence.
  - **Done:** PR merged after the full loop; G3 met; checkbox ticked in the
    task PR before merge; `execute.md` points to Phase 4.

## Phase 4 — Secrets & Env Broker (G4)

Defaults locked for this phase: env bundles are stored once per owner and
assigned to machines (one bundle per machine); bundles are AES-256-GCM
envelope-encrypted with a versioned KEK and per-bundle DEK; users paste plain
`.env` text; machine delivery uses an existing short-lived bootstrap token;
user reveal is explicit and audited; minimal env UI lives at `/app/env`.

- [ ] **4.1 Env bundle schema + ownership constraints**
  - **Branch:** `feat/p4-01-env-schema`
  - **Build:** Migration for:
    - `env_bundles(id uuid pk default gen_random_uuid(), owner_id text not
      null references profiles(clerk_user_id) on delete cascade, name text not
      null check (name = btrim(name) and length(name) between 1 and 100),
      kek_version integer not null check (kek_version > 0), wrapped_dek text
      not null, wrapped_dek_iv text not null, wrapped_dek_tag text not null,
      payload_iv text not null, payload_ciphertext text not null,
      payload_tag text not null, key_count integer not null check (key_count
      between 0 and 200), created_at timestamptz not null default now(),
      updated_at timestamptz not null default now())`; unique
      `(owner_id, name)`; `updated_at` trigger.
    - `env_bundle_assignments(machine_id uuid primary key, bundle_id uuid not
      null, owner_id text not null, assigned_at timestamptz not null default
      now(), foreign key (machine_id, owner_id) references
      machines(id, owner_id) on delete cascade, foreign key (bundle_id,
      owner_id) references env_bundles(id, owner_id) on delete cascade)`.
      Add unique `(id, owner_id)` to `machines` and `env_bundles` to support
      the composite FKs, so one machine has at most one bundle and cross-owner
      assignment is impossible in the DB.
    - Indexes on `env_bundles(owner_id)` and
      `env_bundle_assignments(bundle_id, owner_id)`.

    Enable RLS on both new tables; revoke from
    `public`/`anon`/`authenticated`; grant service-role access only. Add pgTAP
    coverage for duplicate bundle name (including rejected untrimmed/
    whitespace-padded names), cross-owner assignment rejection,
    one-bundle-per-machine, cascade behavior, encrypted-column NOT NULL
    checks, and denied client reads/writes.
  - **Out of scope:** crypto, service/RPCs, routes, UI, key rotation.
  - **Verify:** `bunx supabase db reset`; psql `\d+` shows columns, composite
    FKs, indexes; pgTAP rejects each bad row and passes valid inserts.
  - **Tests/gates:** pgTAP; Bun gates stay green.
  - **Done:** PR merged after the full `AGENTS.md` loop; checkbox ticked in the
    task PR before merge.

- [ ] **4.2 Envelope crypto + `.env` parser**
  - **Branch:** `feat/p4-02-env-crypto`
  - **Build:** Add names-only `QUICKOS_ENV_MASTER_KEY` to `.env.example`
    (32 random bytes, base64). `src/lib/env/crypto.ts` with lazy env read and
    typed `EnvCryptoError` codes: parse `KEY=VALUE` lines (comments/blank
    ignored, CRLF handled, first `=` splits, key
    `^[A-Za-z_][A-Za-z0-9_]*$`, duplicate keys rejected, max 200 keys and
    256 KiB input, values allow `=`, empty value allowed, no NUL). Encrypt
    payload JSON with a random 32-byte per-bundle DEK via AES-256-GCM, wrap
    the DEK with the KEK via AES-256-GCM using random 12-byte IVs, and bind
    AAD to `quickos:env:v1:<owner_id>:<bundle_id>`; zero the DEK buffer after
    use. Output only version, IVs, tags, wrapped DEK, ciphertext, and key
    count. Decrypt validates shape/base64/version, owner+bundle AAD, and JSON
    values; return a typed `invalid_payload`/`decrypt_failed` on any tamper or
    mismatch. Never log plaintext keys, values, DEK, or KEK.
  - **Out of scope:** DB access, services, routes, UI, key rotation.
  - **Verify:** unit tests prove round-trip, unique IVs per encryption, wrong
    KEK/owner/bundle/tampered fields fail, payload does not contain plaintext,
    parser rejects duplicates/bad keys/oversize and preserves `=` values;
    error paths never log secrets.
  - **Tests/gates:** unit tests; all four gates.
  - **Done:** PR merged after the full loop; checkbox ticked in the task PR
    before merge.

- [ ] **4.3 Env bundle service, assignment, audited reveal**
  - **Branch:** `feat/p4-03-env-service`
  - **Build:** `src/lib/env/service.ts` (server-only, owner-scoped via
    `requireUser`), typed errors: `createEnvBundle` trims/validates name +
    env text, generates bundle UUID, encrypts with owner+id, inserts only
    ciphertext columns, maps `23505` to `bundle_name_taken`, audits
    `env_bundle_created` with `{ key_count }` only; `listEnvBundles` returns
    owner summaries (id, name, key_count, updated_at); `updateEnvBundle`
    owner-checks, trims/validates name, re-parses/re-encrypts with the same
    bundle id/owner, updates all crypto columns atomically, audits
    `env_bundle_updated`;
    `revealEnvBundle` owner-checks, decrypts, writes audit
    `env_bundle_revealed` before returning plaintext, and never logs values.
    Migration `assign_machine_env_bundle(p_machine_id, p_owner_id,
    p_bundle_id, p_actor)` service-role-only security definer fixed search
    path: verify owned non-revoked machine, verify owned bundle (or null to
    unassign), upsert/delete assignment, insert audit
    `env_bundle_assigned`/`env_bundle_unassigned` targeting the machine
    without secret metadata. Service wrapper `assignEnvBundle` exposes this
    to actions.
  - **Out of scope:** broker route, UI, deletion UI.
  - **Verify:** unit tests for name/format validation, owner isolation,
    reveal audit-before-return, error mapping, and no plaintext in inserts or
    logs; DB integration proves assignment, cross-owner rejection, unassign,
    and audit rows.
  - **Tests/gates:** unit + DB integration; all four gates.
  - **Done:** PR merged after the full loop; checkbox ticked in the task PR
    before merge.

- [ ] **4.4 Machine env broker route**
  - **Branch:** `feat/p4-04-env-broker`
  - **Build:** `src/lib/env/broker.ts` + `POST /api/machines/env` (Node
    runtime; exclude from Clerk matchers in `src/proxy.ts` and cover in
    `src/proxy.test.ts`). Accept only `Authorization: Bearer <token>` with the
    existing bootstrap-token format; reject missing/malformed/multiple auth with
    a generic 401. Verify via `verifyBootstrapToken` (expiry, token revoke,
    machine revoke/state), then reload the machine and require a non-revoked
    bound machine (`repo_full_name` + `workflow_ref` non-null) with an
    assigned bundle owned by that machine's owner. Reject body over 1 KiB;
    return `{ env }` JSON with `Cache-Control: no-store`; return
    `{ error: "no_bundle" }` with `404` when a bound non-revoked machine has no
    assigned bundle, and generic `401`/`404`/`500` bodies for invalid/expired/
    revoked/unbound/decrypt failures with no internal details. On success write audit `machine_env_delivered` with
    actor `machine:<id>`, target machine id, metadata `{ bundle_id,
    repo_full_name, workflow_ref }` (no keys/values) before returning; never
    log token, env, or ciphertext details.
  - **Out of scope:** workflow template changes, runner injection, UI,
    rate limiting.
  - **Verify:** unit tests for auth parsing, 1 KiB limit, error mapping,
    no-store headers, audit-before-return, and no secret logs; DB integration
    proves a valid bound-machine token receives only its assigned bundle while
    wrong-machine, expired/revoked-token, revoked-machine, unbound, and
    no-bundle cases fail safely.
  - **Tests/gates:** unit + route + DB integration; all four gates.
  - **Done:** PR merged after the full loop; checkbox ticked in the task PR
    before merge.

- [ ] **4.5 Minimal env management UI**
  - **Branch:** `feat/p4-05-env-ui`
  - **Build:** Protected `/app/env` page (`src/app/app/env/page.tsx`) with
    create form (bundle name + `.env` textarea with plain hint, monospace,
    no autocomplete/spellcheck), bundle list with key count/updated timestamp,
    and per-machine assignment selects for owned non-revoked machines; link
    from `/app`. Bundle detail `/app/env/[id]` with Next 16 `await params`,
    UUID validation, owner-scoped lookup, `notFound()` for invalid/unowned:
    update form (name + optional replacement `.env`), explicit Reveal button
    whose plaintext lives only in client action state (cleared on Hide,
    never SSR'd or cached), and delete action with confirmation. Use
    `useActionState` wrappers, `revalidatePath`, `unstable_rethrow`, plain
    error copy (`bundle_name_taken`, invalid env line, etc.), loading/empty/
    error/pending/mobile states, labels, focus, contrast, and 44px targets.
    Never include secret values in URLs, error messages, or logs.
  - **Out of scope:** dashboard polish, secret sharing/teams, provider proxy,
    key rotation.
  - **Verify:** run the app; screenshot loading, empty, populated, reveal,
    update, error, and mobile states; confirm plaintext is absent until
    Reveal and clears on Hide; fresh UI subagent runs/screenshots and reviews
    with `ui-ux-laws`, citing law IDs; fix reproduced findings and dismiss
    false positives in writing.
  - **Tests/gates:** component/action tests for authz, validation, assignment,
    reveal state clearing, and error mapping; all four gates including UI
    review.
  - **Done:** PR merged after the full loop; checkbox ticked in the task PR
    before merge.

- [ ] **4.6 G4 verification matrix**
  - **Branch:** `feat/p4-06-g4`
  - **Build:** Automate and record the G4 matrix: create/update/reveal/assign
    bundle as owner; non-owner list/reveal/update/assign denied; DB columns
    and audit rows contain no plaintext values (scan with psql and assert no
    secret substrings in logs); reveal writes `env_bundle_revealed` before
    returning; broker returns env only to the token's matching bound machine;
    wrong/expired/revoked token, revoked machine, unbound machine,
    cross-owner bundle, and no bundle all fail; response uses `no-store`;
    decrypt tamper/wrong-AAD fails. Run the app locally with a fixture master
    key + local Supabase: create a bundle via UI, assign to a machine, obtain
    a machine token, fetch env from the broker, reveal via UI, inspect audit
    rows, and show DB ciphertext via psql. Record commands/output/screenshots
    in the PR body; update `execute.md` to Phase 5 planning.
  - **Out of scope:** Phase 5 runner/workflow injection, snapshots, key
    rotation, external secret providers.
  - **Verify:** matrix green; no plaintext at rest/logs; audited reveal;
    broker matching and negative cases pass.
  - **Tests/gates:** matrix + all four gates + local app/DB evidence.
  - **Done:** PR merged after the full loop; G4 met; checkbox ticked in the
    task PR before merge; `execute.md` points to Phase 5.

## Phase 5 — Runner Agent, Tunnel & Self-Chain (G5)

Defaults locked for this phase: standalone Node 24 runner agent under `agent/`
using QuickOS HTTP APIs only (for Phase 9 reuse); `code-server 4.151.0` bound
to `127.0.0.1` with per-generation password auth (never `--auth none`);
`cloudflared 2026.12.2` Quick Tunnel (`https://*.trycloudflare.com`; random
host per boot, no SLA, 200 in-flight cap, no SSE); generation-fenced tunnel
slots; short-lived `machine_tokens` (5-minute TTL, rotated on heartbeat, no
long-lived tokens) optionally scoped to `generation`; overlap self-chain via
server-side GitHub App dispatch (runner never holds App keys).

- [ ] **5.1 Runtime state + tunnel slot schema**
  - **Branch:** `feat/p5-01-runtime-schema`
  - **Build:** Update `src/lib/machines/lifecycle.ts` and DB function
    `public.transition_machine(uuid, text, text, text)` to allow
    `stopped → starting` and `failed → starting` (keeping `revoked` terminal).
    Add migration columns on `machines`:
    - `active_generation bigint not null default 0 check (active_generation >= 0)`
    - `dispatched_generation bigint not null default 0 check (dispatched_generation >= active_generation)`
    - `desired_state text not null default 'stopped' check (desired_state in ('running', 'stopped'))`
    - `active_run_id bigint null`, `active_run_url text null`
    - `pending_run_id bigint null`, `pending_run_url text null`
    - `dispatch_claimed_at timestamptz null`
    - `started_at timestamptz null`, `stopped_at timestamptz null`
    Add nullable `generation bigint null check (generation > 0)` to
    `machine_tokens` (index on `(machine_id, generation)` where
    `revoked_at is null`). Add table `machine_tunnels(id uuid pk default
    gen_random_uuid(), machine_id uuid not null references machines(id) on
    delete cascade, generation bigint not null check (generation > 0),
    tunnel_url text not null check (tunnel_url ~ '^https://[a-z0-9-]+\.trycloudflare\.com$'),
    status text not null check (status in ('live', 'stale', 'revoked')),
    kek_version integer not null check (kek_version > 0), wrapped_dek text not
    null, wrapped_dek_iv text not null, wrapped_dek_tag text not null,
    secret_iv text not null, secret_ciphertext text not null, secret_tag text
    not null, last_heartbeat_at timestamptz not null default now(),
    lease_expires_at timestamptz not null, revoked_at timestamptz null,
    created_at timestamptz not null default now(), updated_at timestamptz not
    null default now(), unique (machine_id, generation))`; partial unique index
    on `machine_tunnels(machine_id)` where `status = 'live'`; `updated_at`
    trigger. Reuse Phase 4's AES-256-GCM envelope pattern with AAD
    `quickos:tunnel:v1:<owner_id>:<machine_id>:<generation>` so the
    `code-server` passphrase is never stored plaintext. Enable RLS on
    `machine_tunnels`; revoke from `public`/`anon`/`authenticated`; grant
    service-role access only. Add pgTAP tests for retry/restart transitions,
    `revoked` terminal, generation ordering/uniqueness, single live tunnel per
    machine, `trycloudflare.com` HTTPS check, and denied client access.
  - **Out of scope:** RPCs, API routes, agent code, workflow changes, UI.
  - **Verify:** `bunx supabase db reset`; psql `\d+` shows columns, checks,
    indexes, and RLS; pgTAP passes valid/invalid matrix; lifecycle unit tests
    cover `stopped`/`failed → starting`.
  - **Tests/gates:** pgTAP + unit tests; all four gates.
  - **Done:** PR merged after the full `AGENTS.md` loop; checkbox ticked in the
    task PR before merge.

- [ ] **5.2 Runner registration, heartbeat & fencing APIs**
  - **Branch:** `feat/p5-02-runner-api`
  - **Build:** Update `src/lib/tokens/bootstrap-token.ts` so
    `verifyBootstrapToken` selects and returns `generation: number | null`.
    Add service-role-only, security-definer, fixed-search-path DB RPCs:
    - `register_machine_tunnel(...)`: locks machine; rejects revoked,
      `desired_state <> 'running'`, `p_generation <= 0`, or out-of-window
      generations (require `p_generation > active_generation` and
      `p_generation <= dispatched_generation`, except idempotent retry on an
      already-promoted `machine_tunnels` row for `p_generation` with the same
      `tunnel_url`); promotes `active_generation = p_generation`, moves
      `pending_run_id`/`pending_run_url` into `active_run_id`/`active_run_url`
      (clearing `pending_*`) when set, marks any prior `live` tunnel `stale`,
      inserts/activates the new `live` tunnel with encrypted passphrase,
      transitions `starting → running` (no-op if already `running` during
      overlap handoff), issues a rotated 5-minute generation-scoped
      `machine_tokens` row (keeping the caller's `generation IS NULL` bootstrap
      token valid for its remaining 5-minute TTL so an idempotent same-URL
      retry succeeds if the response is lost), inserts audit
      `machine_tunnel_registered` without secrets, and returns
      `{ tunnel_id, active_generation, lease_expires_at, token,
      token_expires_at }`.
    - `heartbeat_machine_tunnel(...)`: locks machine; rejects revoked or stale
      `p_generation <> active_generation` (so superseded generations receive a
      fencing `409`); revokes any remaining `generation IS NULL` bootstrap
      tokens on the first heartbeat from the promoted generation (proving the
      runner received its generation-scoped lease token); updates
      `last_heartbeat_at` + `lease_expires_at`; when
      `desired_state = 'running'`, rotates a 5-minute generation-scoped token
      and returns `{ stop_requested: false, active_generation,
      lease_expires_at, token, token_expires_at }`; when
      `desired_state = 'stopped'`, does not rotate/issue a new token and
      returns `{ stop_requested: true, active_generation, lease_expires_at }`.
    - `report_machine_state(...)`: accepts `stopped`/`failed` when
      `p_generation = active_generation`, or `p_generation =
      dispatched_generation` while `state in ('starting', 'stopping')`
      (pre-registration boot failure or stop race), ignoring/rejecting stale
      exiting predecessors so they never clobber a live successor; marks active
      tunnel `revoked`/`stale`, revokes remaining `machine_tokens` for that
      machine, and writes audit `machine_stopped` / `machine_failed` with
      `{ generation }`.
    Add routes (Node runtime, exclude from Clerk matchers in `src/proxy.ts`
    and cover in `src/proxy.test.ts`, Bearer token verified via
    `verifyBootstrapToken` + generation check, 4 KiB body limit,
    `Cache-Control: no-store`, strict `https://*.trycloudflare.com` URL check
    with no credentials/query/fragment): `POST /api/machines/tunnel`,
    `POST /api/machines/heartbeat`, `POST /api/machines/status`. Require
    non-null `token.generation === body.generation` on `/api/machines/heartbeat`
    (and allow `generation === null` on `/api/machines/tunnel` for initial boot
    and on `/api/machines/status` only while `state in ('starting', 'stopping')`
    matching `dispatched_generation`). Reuse Phase 4 envelope crypto helper for
    the passphrase. Never log tokens, passphrases, or ciphertext.
  - **Out of scope:** Start/Stop/self-chain dispatch, agent binary/script,
    workflow template, UI.
  - **Verify:** unit tests for URL validation, fencing error mapping, token
    rotation, and no-store/body-limit guards; route + DB integration prove
    promotion, stale-writer 409, overlap keeping `running`, `stop_requested`
    signaling, revoked rejection, and zero secret logs.
  - **Tests/gates:** unit + route + DB integration; all four gates.
  - **Done:** PR merged after the full loop; checkbox ticked in the task PR
    before merge.

- [ ] **5.3 Control-plane Start, Stop, Revoke-run & Self-chain API**
  - **Branch:** `feat/p5-03-start-stop-self-chain`
  - **Build:** Extend `src/lib/github/client.ts` with
    `cancelWorkflowRun(installationToken, repo, runId)` (tolerate `404`/`409`
    when already completed). Add owner-scoped services in
    `src/lib/machines/runtime-service.ts`:
    - `startMachine(machineId)`: requires bound non-revoked machine in
      `pending`/`stopped`/`failed`; allocates
      `next_gen = greatest(active_generation, dispatched_generation) + 1`,
      sets `dispatched_generation = next_gen` (leaving `active_generation`
      unpromoted until `register_machine_tunnel`), sets
      `desired_state = 'running'`, transitions → `starting`, dispatches
      workflow with `{ bootstrap_url, generation: next_gen,
      max_runtime_seconds }`, saves `active_run_id`/`active_run_url`, audits
      `machine_start_requested`; transitions to `failed` cleanly if dispatch
      fails.
    - `stopMachine(machineId)`: sets `desired_state = 'stopped'`, calls
      `cancelWorkflowRun` best-effort for both `active_run_id` and
      `pending_run_id`, revokes live `machine_tunnels` immediately (blocking
      Open), and audits `machine_stop_requested`. If called while
      `state = 'starting'` (no tunnel registered yet) or while
      `state = 'stopping'` (completing a canceled/unresponsive run), revoke
      remaining `machine_tokens` and transition straight to `stopped`
      (`starting → stopping → stopped` or `stopping → stopped`) so the machine
      can never get stuck in `stopping`. When called from `running`,
      transition `running → stopping` and keep existing short-lived lease
      tokens valid until `report_machine_state('stopped')` (or their 5-minute
      expiry) so the next heartbeat delivers `stop_requested: true` and
      `status` transitions `stopping → stopped` cleanly (without rotating new
      tokens).
    - Extend machine revoke flow so killing a machine also revokes all
      `machine_tunnels` + `machine_tokens` immediately and cancels
      `active_run_id`/`pending_run_id` best-effort.
    Add `POST /api/machines/self-chain` (Node runtime, exclude from Clerk
    matchers in `src/proxy.ts` and cover in `src/proxy.test.ts`, Bearer lease
    token with non-null `token.generation === active_generation`, `no-store`):
    verifies `state = 'running'`, `desired_state = 'running'`, not revoked;
    atomically claims `dispatched_generation = active_generation + 1` with
    `dispatch_claimed_at = now()`; if already claimed and `pending_run_id` is
    recorded, returns idempotent `200` with
    `{ next_generation: dispatched_generation, run_url: pending_run_url,
    already_dispatched: true }`; if claimed with `pending_run_id is null` and
    `dispatch_claimed_at` is fresh (< 60 s, dispatch in flight), returns
    retryable `409`/`503` instead of a premature `200`; if
    `dispatch_claimed_at` is stale (>= 60 s, handler lost before dispatch/
    save), atomically refreshes `dispatch_claimed_at = now()` and retries the
    dispatch; otherwise dispatches `generation + 1` using the server's GitHub
    App installation token (never exposed to the runner), saves
    `pending_run_id`/`pending_run_url` (clearing `dispatch_claimed_at`), audits
    `machine_self_chain_dispatched`; on dispatch failure conditionally resets
    `dispatched_generation` back to `active_generation` and clears
    `dispatch_claimed_at` (only where `pending_run_id is null`) so a retry
    succeeds without clobbering a promoted successor.
  - **Out of scope:** agent process, workflow YAML edit, Open route, UI.
  - **Verify:** unit tests for start/stop/revoke/self-chain orchestration,
    idempotent retry, dispatch-failure rollback, and best-effort cancel; DB
    integration + route tests prove generation advancement, revocation cleanup,
    and zero leaked App credentials.
  - **Tests/gates:** unit + route + DB integration; all four gates.
  - **Done:** PR merged after the full loop; checkbox ticked in the task PR
    before merge.

- [ ] **5.4 Portable runner agent (`agent/`)**
  - **Branch:** `feat/p5-04-runner-agent`
  - **Build:** Standalone Node 24 TypeScript runner under `agent/` (no Next.js
    imports, no GitHub App secrets, HTTP APIs only so Phase 9 BYO boxes can
    reuse it). Boot sequence: read `QUICKOS_BOOTSTRAP_URL`,
    `QUICKOS_GENERATION`, `QUICKOS_MAX_RUNTIME_SECONDS` (default `19800` =
    5h30m), and GitHub OIDC env (`ACTIONS_ID_TOKEN_REQUEST_URL`/
    `ACTIONS_ID_TOKEN_REQUEST_TOKEN`); exchange OIDC → bootstrap token
    (`POST /api/bootstrap`); fetch env (`POST /api/machines/env`, fail closed
    on non-200 except explicit `no_bundle` 404, write to tmpfs `0600` file,
    never stdout); generate random per-boot `code-server` password; start
    `code-server 4.151.0` bound strictly to `127.0.0.1:<port>` with
    `PASSWORD` auth (never `--auth none`); start `cloudflared 2026.12.2` Quick
    Tunnel targeting `http://127.0.0.1:<port>` and parse the
    `https://*.trycloudflare.com` URL from stderr; register via
    `POST /api/machines/tunnel`. Heartbeat loop (every 30 s): rotate lease
    token, exit cleanly on `stop_requested` or `401`/revoked, exit `0` without
    reporting `stopped` when fenced/superseded (`409`); report `failed` on
    unexpected child exit. At runtime budget, call
    `POST /api/machines/self-chain`, poll heartbeats until superseded (bounded
    wait, reporting failure only if still active at timeout), then shut down
    children cleanly. Trap `SIGTERM`/`SIGINT` to stop children and unlink the
    env file. Redact tokens, env values, and passwords from all logs/errors.
    Include a single-file Node 24 bundle script (`bun build agent/index.ts
    --target=node --outfile=dist/quickos-agent.mjs`) so Task 5.5 can fetch and
    verify a checksum-pinned artifact.
  - **Out of scope:** workflow YAML install steps, dashboard UI, snapshots.
  - **Verify:** unit tests with a fake HTTP control plane + fake child-process
    spawner covering happy boot, env fetch failure, tunnel URL parsing, token
    rotation, `stop_requested` exit, child crash `failed` report, overlap
    self-chain handoff + `409` superseded exit, and secret redaction.
  - **Tests/gates:** unit tests; all four gates.
  - **Done:** PR merged after the full loop; checkbox ticked in the task PR
    before merge.

- [ ] **5.5 Workflow template update for runner agent**
  - **Branch:** `feat/p5-05-runner-workflow`
  - **Build:** Update `src/lib/github/workflow-template.ts` to keep
    `bootstrap_url` and add `generation` and `max_runtime_seconds` inputs on
    `workflow_dispatch`, passing every input through `env:` (never raw
    `${{ inputs.* }}` in shell). Set `timeout-minutes: 350` and
    `permissions: { contents: read, id-token: write }`. Install pinned
    `cloudflared 2026.12.2` and `code-server 4.151.0` with SHA-256 checksum
    verification (verify exact release asset names and digests against
    official upstream releases before coding; no unverified pipe-to-shell),
    set up Node 24, run the Task 5.4 runner agent bundle downloaded from a
    pinned release URL (`QUICKOS_AGENT_URL`) and verified against
    `QUICKOS_AGENT_SHA256` (publishing the built artifact to a GitHub release
    before Task 5.8 live proof), and add an `always()` cleanup step removing
    temporary env/auth files. Keep `workflow_conflict` safe (no silent
    overwrite of user-edited workflow files).
  - **Out of scope:** snapshot restore/checkpoint (Phase 6), UI, live run.
  - **Verify:** unit tests validate generated YAML structure, permissions,
    timeout, input-via-`env:` injection safety, pinned versions + SHA-256
    checks, and cleanup step.
  - **Tests/gates:** unit tests; all four gates.
  - **Done:** PR merged after the full loop; checkbox ticked in the task PR
    before merge.

- [ ] **5.6 Gated Open flow & dashboard runtime controls**
  - **Branch:** `feat/p5-06-open-ui`
  - **Build:** Add `GET /api/machines/[id]/open` (Clerk-protected,
    owner-checked, `Cache-Control: no-store`): verify machine is owned,
    `running`, and has a `live` tunnel with heartbeat within the stale window
    (90 s); return plain 404/409 when stopped/stale/revoked; write audit
    `machine_opened` (`actor` = user id, `target` = machine id, metadata
    `{ generation, tunnel_id }`); redirect or render the launch handoff with
    explicit one-click passphrase reveal (decrypted only on explicit owner
    action, never SSR'd in page props or URL query params) so the public
    Quick Tunnel stays behind `code-server` auth. Update `/app` and
    `/app/machines/[id]` with Start (`pending`/`stopped`/`failed` when bound),
    Stop (`starting`/`running`), Revoke kill switch, live/stale/revoked tunnel
    status + last heartbeat + generation badge, active run URL link, and gated
    Open button. Include loading, empty, error, pending, and mobile states,
    accessible labels, focus, contrast, and 44px targets.
  - **Out of scope:** dashboard polish/walkthrough (Phase 7), loopback auth
    proxy, snapshots, custom domains.
  - **Verify:** run the app; screenshot loading, stopped, starting, running/
    live, stale, stopping, revoked, open-handoff, error, and mobile states;
    fresh UI subagent runs/screenshots and reviews with `ui-ux-laws`, citing
    law IDs; fix reproduced findings and dismiss false positives in writing.
  - **Tests/gates:** route/action/component tests for authz, stale/revoked
    denial, audit-before-open, state rendering, and error mapping; all four
    gates including UI review.
  - **Done:** PR merged after the full loop; checkbox ticked in the task PR
    before merge.

- [ ] **5.7 Overlap handoff, staleness & stop/revoke matrix**
  - **Branch:** `feat/p5-07-g5-matrix`
  - **Build:** Automated integration test suite covering the G5 matrix:
    Start → register `gen 1` → heartbeat/rotate → live tunnel → gated Open
    (owner allowed + audited; non-owner, stale, stopped, revoked denied) →
    self-chain idempotency (`gen 1` triggers `gen 2` once) → overlap promotion
    (`gen 2` promotes slot, `gen 1` marked stale, late `gen 1` heartbeat/
    status rejected 409, `gen 1` exit leaves `gen 2` live) → staleness expiry
    past 90 s denies Open → Stop revokes tunnel immediately, signals
    `stop_requested` (no new token minted), and `status('stopped')` revokes
    remaining tokens → Revoke blocks all future API calls/transitions → DB and
    logs contain no plaintext tokens, env values, or `code-server` passphrases.
  - **Out of scope:** live GitHub Actions execution, snapshots, Phase 7 UX.
  - **Verify:** full matrix suite passes against local Supabase; print
    pass/fail summary table in PR body.
  - **Tests/gates:** integration matrix; all four gates.
  - **Done:** PR merged after the full loop; checkbox ticked in the task PR
    before merge.

- [ ] **5.8 G5 verification + live proof**
  - **Branch:** `feat/p5-08-g5`
  - **Build:** End-to-end live proof on the scratch repo with real GitHub App,
    public HTTPS URL, and a fixture Phase 4 env bundle: Start from dashboard →
    job boots `code-server` + `cloudflared` → live tunnel appears on dashboard
    → gated Open reaches authenticated `code-server` → trigger overlap handoff
    with a short `max_runtime_seconds` drill (`gen 1 → gen 2` with zero
    clobber) → Stop exits the runner and revokes tunnel/token → Revoke kill
    switch verified. If live resources or credentials are unavailable, stop
    and ask; do not mark G5 green. Record commands, run URLs, handoff trace,
    audit rows, and screenshots in the PR body; update `execute.md` to
    Phase 6 planning.
  - **Out of scope:** Phase 6 snapshots/R2/restic, Phase 7 dashboard polish.
  - **Verify:** Start → boot → live tunnel → gated Open → overlap handoff →
    stop/revoke all proven live; automated matrix green.
  - **Tests/gates:** matrix + all four gates + live evidence.
  - **Done:** PR merged after the full loop; G5 met; checkbox ticked in the
    task PR before merge; `execute.md` points to Phase 6.

## Phase 6+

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
