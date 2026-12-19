# TODO/execute.md — nearest milestone & current work

> Check this file first. Only work on the "Current milestone" until its exit
> gate passes. Mark checkboxes only after verifying.

## Current milestone — Phase 0: Runtime Proof

- **Branch:** worked directly on `main` per the user's "in this repo only" instruction (no `spike/actions-quick-tunnel` branch created)
- **Status:** **Phase 0 complete — G0 PASS with documented caveats (2026-12-19).**
  Runtime proof: run `50511700233`, commit `8432029`. Real self-chain overlap
  and bounded soak: runs `50517812300` (gen 1) and `50517901597` (gen 2), both
  `success`, commit `2df396d`. Decisions recorded in `docs/experiments.md` §7.
  No Next.js app scaffold yet; Phase 1 not started.
- **Goal:** prove the risky mechanics of the GitHub Actions runtime + Quick
  Tunnel path in a throwaway repo before building the control plane.

### Checklist

- [ ] Create a dedicated GitHub test repo/account for exploration (isolate
      policy risk from primary accounts).
      - _Not done — user-directed exception / accepted risk:_ ran in existing
        public `Utkarshchaudhary009/QuickOs` because the user directed work "in
        this repo only." Public logs/artifacts/`spike-state` are world-readable;
        secret scans were clean. Private repo/account remains recommended
        before design-partner use (see `docs/threat-memo.md`).
- [x] Manual `workflow_dispatch` workflow on `ubuntu-latest`:
  - minimum permissions: `contents: read`, `id-token: write`,
    `actions: write` (self-chain used a separate workflow with
    `contents: write` only, for `spike-state`);
  - start a loopback web terminal (ttyd for spike speed), bound to
    `127.0.0.1`;
  - put an **origin auth gate** in front (one-time ticket → HttpOnly session
    cookie); nothing reachable without it except the non-sensitive `/healthz`
    liveness endpoint added for overlap probing;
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
- [x] Dry-run self-chain overlap in a shortened test: concurrency group per
      machine+generation; successor starts, restores, publishes new URL;
      predecessor exits. Measure handoff downtime.
      - _Verified (spike scope):_ real runs `50517812300` / `50517901597`
        (`.github/workflows/spike-selfchain.yml`, commit `2df396d`) with
        concurrency group `spike-selfchain-gen-${{ github.event.inputs.generation }}`.
        Successor published its new URL and was healthy 156.4 s before
        predecessor loss; continuous external probe 332/332, max gap 620 ms;
        gen 1 healthy 47.4 s after dispatch, gen 2 20.7 s. State was published
        via `spike-state`; there was no durable app workspace to restore yet
        (persistence remains the R2/restic plan below), and a duplicate
        same-generation run was not separately tested.
- [x] Test Quick Tunnel behavior: boot→URL latency, WebSocket persistence and
      reconnect, random URL on restart, drops under load.
      - _Verified:_ run `50511700233` measured boot→URL 3099/3357 ms, ready
        6237/18459 ms, random URL changed `true`, WS/WSS upgrade + reconnect
        `101`, 20 concurrent auth GETs 20/20. Self-chain run `50517901597`
        added a 60 s WSS soak (30/30 frames, 11 pings, 0 drops/reconnects/
        errors; RTT p50 15 ms) and a 35 s 3-client load (211/211 HTTP 200,
        0 errors; p50 38 ms). Tunnel readiness stayed variable (31.1 s vs
        5.7 s). Reconnect-after-drop was not exercised through a real tunnel.
- [x] Record timings/failures in a notes doc (e.g. `docs/experiments.md`) +
      write short threat memo + acknowledge ToS-risk note.
      - _Verified:_ `docs/experiments.md` and `docs/threat-memo.md` updated
        with run `50511700233` / commit `8432029` and self-chain evidence
        from runs `50517812300` / `50517901597` / commit `2df396d`, including
        Quick Tunnel ToS-risk acknowledgment and state-branch/code-server
        threat notes.
- [x] Decide default interface for Phase 5: T3 Code v0.1.17 vs code-server
      v4.151.0 (spike may use ttyd only for speed).
      - _Decided:_ **code-server v4.151.0** for the Phase 5 MVP. Tested locally
        behind the gate (loopback): `/healthz` ready 343–446 ms, RSS ~76–78 MB,
        auth `/` 200 workbench, WS `/` + `/healthz` 101 with
        `--trusted-origins '*.trycloudflare.com'` (needed because the gate
        rewrites Host; evil origin 403), unauth 401. Not yet run through the
        public tunnel. T3 Code v0.1.17 was **not** tested behind the gate and
        remains an untested alternative; notes in `docs/experiments.md` §7.
- [x] Decide repo-connect path: manual workflow copy (no Workflows write)
      vs GitHub App auto-commit (needs Workflows write).
      - _Decided:_ **manual workflow copy for MVP** — least privilege avoids
        granting Workflows write or an App install/revoke lifecycle; runtime
        needs `contents: read` + `id-token: write` (self-chain spike added
        scoped `contents: write` only for `spike-state`). GitHub App
        auto-commit remains a later option if onboarding friction justifies
        `workflows` permission. Not tested end-to-end.
- [x] Decide persistence comparison plan: artifacts/cache experiment vs R2 +
      restic directly.
      - _Decided plan:_ **R2 + restic restore drill next** (bounded backup →
        fresh-runner restore, measure RTO, verify integrity) vs an
        artifacts/cache restore. Not executed: no R2 credentials exist in this
        environment and nothing was faked. Known so far: runner workspaces are
        ephemeral, artifacts upload only at job end with 7-day retention, and
        the tunnel URL changes on restart.

### Exit gate G0

- Dispatch → gated UI reachable in **< 3 min** (stretch < 2).
- Gate rejects unauthenticated HTTP **and** WebSocket requests.
- OIDC sample captured and matched against expected claims.
- Self-chain overlap handoff gap measured (< 2 min goal).
- No secrets in logs or tunnel output.
- If GitHub blocks/restricts the workflow or legal review says stop: freeze
  the Actions path and switch to Phase 9 (`feat/byo-runtime-bridge`).

**G0 status (2026-12-19 — runtime run `50511700233` commit `8432029`; self-chain
runs `50517812300` / `50517901597` commit `2df396d`):**
- Dispatch → gated UI: **PASS** — 28.4 s runtime spike; 47.4 s self-chain gen 1;
  20.7 s self-chain gen 2.
- Unauth HTTP + WS rejection: **PASS** — runtime 12/12; self-chain 8/8 per
  generation through each tunnel; external unauth `/` 401 for both URLs.
  Exception: non-sensitive `/healthz` liveness endpoint returns 200.
- OIDC claims: **PASS for claim contract**; signature verification + durable
  replay store are Phase 2.
- Self-chain overlap: **PASS** — real runs overlap 156,440 ms observed
  (156,863 ms published); continuous external probe 332/332, max gap 620 ms,
  0 failures; successor healthy 156.4 s before predecessor loss.
- No secrets in logs/state/tunnel output: **PASS** — pattern scan clean over
  both run logs, artifacts, and `spike-state`; only non-secret state published.
- GitHub Actions: no block observed; scoped `contents: write` worked.
- **Result: G0 PASS with documented caveats.** Phase 0 complete: runtime,
  gate, OIDC contract, Quick Tunnel behavior, real self-chain overlap, bounded
  soak, and decisions (code-server, manual workflow copy, R2+restic plan) are
  recorded. Caveats: public-repo/user-directed exception; T3 Code untested;
  R2+restic restore drill not run; JWKS/replay store deferred to Phase 2.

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
