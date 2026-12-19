# TODO/execute.md — nearest milestone & current work

> Check this file first. Only work on the "Current milestone" until its exit
> gate passes. Mark checkboxes only after verifying.

## Current milestone — Phase 0: Runtime Proof

- **Branch:** `spike/actions-quick-tunnel` (create when the repo is initialized)
- **Status:** Phase 0 spike executed 2026-12-19 (run `50511700233`, commit
  `8432029`): Actions runtime, origin gate, OIDC claim contract, tunnel and
  handoff simulation measured. Real self-chain overlap and decisions below
  remain open; no Next.js app scaffold yet.
- **Goal:** prove the risky mechanics of the GitHub Actions runtime + Quick
  Tunnel path in a throwaway repo before building the control plane.

### Checklist

- [ ] Create a dedicated GitHub test repo/account for exploration (isolate
      policy risk from primary accounts).
      - _Open:_ ran in existing public `Utkarshchaudhary009/QuickOs` as
        instructed; private repo/account still recommended (public logs
        verified secret-free, see `docs/threat-memo.md`).
- [x] Manual `workflow_dispatch` workflow on `ubuntu-latest`:
  - minimum permissions: `contents: read`, `id-token: write`,
    `actions: write` (for later self-chain);
  - start a loopback web terminal (ttyd for spike speed), bound to
    `127.0.0.1`;
  - put an **origin auth gate** in front (one-time ticket → HttpOnly session
    cookie); nothing reachable without it;
  - start `cloudflared tunnel --url` pointing at the gate, not at the service.
  - _Verified:_ run `50511700233` on commit `8432029`; all 12 self-tests pass,
    including unauth HTTP/WS `401` on loopback and via tunnel; `.github/workflows/spike-runtime.yml`.
- [x] Capture real GitHub OIDC JWT claims (`id-token: write`, print payload
      only — no token logging) to lock the bootstrap verification contract:
      `iss`, `aud`, `repository_id`, `repository_owner_id`, `ref`,
      `workflow_ref`, `job_workflow_ref`, `event_name`, `exp`, `iat`, `jti`.
      - _Verified:_ run `50511700233`; claims matched, validation `ok=true`;
        sample in `docs/experiments.md`. JWKS signature verification deferred
        to Phase 2.
- [ ] Dry-run self-chain overlap in a shortened test: concurrency group per
      machine+generation; successor starts, restores, publishes new URL;
      predecessor exits. Measure handoff downtime.
      - _Partial (local simulation only):_ `spike/chain/handoff.mjs` overlap
        max gap 23 ms vs cold 182 ms; no real second workflow dispatch, state
        restore, concurrency group, or real tunnel URL handoff yet.
- [ ] Test Quick Tunnel behavior: boot→URL latency, WebSocket persistence and
      reconnect, random URL on restart, drops under load.
      - _Partial:_ run `50511700233` measured boot→URL 3099/3357 ms, ready
        6237/18459 ms, random URL changed `true`, WS/WSS upgrade + reconnect
        `101`, 20 concurrent auth GETs 20/20. Long-lived WS soak and sustained
        load drops not yet tested.
- [x] Record timings/failures in a notes doc (e.g. `docs/experiments.md`) +
      write short threat memo + acknowledge ToS-risk note.
      - _Verified:_ `docs/experiments.md`, `docs/threat-memo.md` (includes
        Quick Tunnel ToS-risk acknowledgment), recorded against run
        `50511700233` on commit `8432029` (docs added in follow-up commit).
- [ ] Decide default interface for Phase 5: T3 Code v0.1.17 vs code-server
      v4.151.0 (spike may use ttyd only for speed).
      - _Open:_ ttyd only; neither UI run behind the gate. Notes in
        `docs/experiments.md` §7.
- [ ] Decide repo-connect path: manual workflow copy (no Workflows write)
      vs GitHub App auto-commit (needs Workflows write).
      - _Open (provisional):_ manual workflow copy recommended from
        least-privilege evidence; not end-to-end tested.
- [ ] Decide persistence comparison plan: artifacts/cache experiment vs R2 +
      restic directly.
      - _Open (provisional):_ R2 + restic likely; no restore comparison
        experiment run yet.

### Exit gate G0

- Dispatch → gated UI reachable in **< 3 min** (stretch < 2).
- Gate rejects unauthenticated HTTP **and** WebSocket requests.
- OIDC sample captured and matched against expected claims.
- Self-chain overlap handoff gap measured (< 2 min goal).
- No secrets in logs or tunnel output.
- If GitHub blocks/restricts the workflow or legal review says stop: freeze
  the Actions path and switch to Phase 9 (`feat/byo-runtime-bridge`).

**G0 status (2026-12-19, run `50511700233`, commit `8432029`):**
- Dispatch → gated UI: **PASS** (~28.4 s from run creation, ~17.4 s from job start).
- Unauth HTTP + WS rejection: **PASS** (loopback + tunnel, 12/12 self-tests).
- OIDC claims: **PASS for claim contract**; signature verification is Phase 2.
- Self-chain overlap: **PARTIAL** — local simulation 23 ms max gap; real
  self-chain not yet measured.
- No secrets in logs/tunnel output: **PASS** (pattern scan clean).
- GitHub Actions: no block observed.
- **Result:** runtime/tunnel/OIDC path proven; G0 not fully closed pending a
  real self-chain overlap test and the open decisions in §7 of
  `docs/experiments.md`.

## Guardrails (keep these while exploring)

- Private prototype only: own repos / 2–5 design partners' test repos; test
  credentials only; no public launch or marketing.
- Quick Tunnel is public to anyone with the URL — the origin auth gate is
  mandatory; service binds loopback.
- Never log secrets/tokens; encrypt env bundles at rest; OIDC claim pinning
  (custom `aud`, numeric repo IDs, pinned workflow ref, reject forks/PRs,
  one-time `jti`).
- Keep runner/tunnel logic in a standalone agent script + HTTP APIs so
  Phase 9 can reuse ~80% if Actions cannot continue.
- UI labels runtime as **Experimental**.

## Roadmap (after Phase 0)

| # | Phase | Branch | Depends on | Exit gate |
|---|---|---|---|---|
| 0 | Runtime Proof | `spike/actions-quick-tunnel` | — | G0 |
| 1 | Control Plane Foundation | `feat/control-plane-auth` | P0 | G1 |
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
cloudflared 2026.12.2 · T3 Code 0.1.17 or code-server 4.151.0 · restic 0.20.0 ·
Node 24.

Gates once app exists: `npm run lint`, `npm run typecheck`, `npm run build`.
