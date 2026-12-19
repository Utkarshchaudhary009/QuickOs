# Phase 0 — Runtime Proof experiments

Executed 2026-12-19 in `Utkarshchaudhary009/QuickOs`.

- **Workflow:** `.github/workflows/spike-runtime.yml` (`workflow_dispatch`)
- **Run:** [50511700233](https://github.com/Utkarshchaudhary009/QuickOs/actions/runs/50511700233) — conclusion **success**
- **Commit:** `843202967ecd8fc9f4da3affbd821ebc6a6d8276`
- **Self-chain runs:** `.github/workflows/spike-selfchain.yml` — [50517812300](https://github.com/Utkarshchaudhary009/QuickOs/actions/runs/50517812300) (gen 1 predecessor) and [50517901597](https://github.com/Utkarshchaudhary009/QuickOs/actions/runs/50517901597) (gen 2 successor + soak) — both **success**, commit `2df396daa75e7b7d6e3be5fca1c4381c47f5870f`.
- **Runner:** `ubuntu-latest` resolved to Ubuntu 26.04.1 LTS (`ubuntu-26.04` image), Node `v24.24.0`, ttyd `1.7.7`, cloudflared `2026.12.2`
- **Permissions requested:** `contents: read`, `id-token: write`, `actions: write`. GitHub's job log showed `Actions: write`, `Contents: read`, `Metadata: read`; `actions: write` was not used in Phase 0.
- **Topology:** `cloudflared tunnel --url http://127.0.0.1:18080` → origin gate on loopback → ttyd on loopback `127.0.0.1:17681`. The tunnel never points at ttyd directly.
- **Guardrails:** the repo is public, so run logs and artifacts are world-readable. No ticket, cookie, token, or secret was printed. The ephemeral ticket was deleted before artifact upload and the self-test scanned for JWT/ticket/cookie patterns (no matches). Ephemeral tunnel URLs appear in artifacts; they were dead when the job ended.

## 1. Dispatch → gated UI latency

| Event | Timestamp (UTC) | Delta |
|---|---|---|
| Workflow run created (`workflow_dispatch`) | 16:33:36 | — |
| Job started | 16:33:47 | +11 s |
| ttyd ready (loopback HTTP 200) | 16:33:58.226 | ~+11.2 s from job start |
| Gate ready (loopback HTTP 401) | 16:33:58.458 | +0.2 s |
| cloudflared published `*.trycloudflare.com` URL | 16:34:01.560 | **3099 ms** from cloudflared start |
| Tunnel URL reached gate and got 401 | 16:34:04.071 | **6237 ms** from cloudflared start |
| Authenticated UI returned HTTP 200 | 16:34:04.382 | — |
| Job completed | 16:34:30 | total job ~43 s |

- **Created → gated UI reachable: ~28.4 s** (well under the 3 min gate and 2 min stretch).
- **Job start → gated UI reachable: ~17.4 s.**

## 2. Origin auth gate + self-tests

All 12 self-tests passed in 802 ms (`selftest.json` / `selftest.log`).

| Test | Result | Measurement |
|---|---|---|
| Unauthenticated HTTP to loopback gate | PASS | `401` in 27 ms |
| Unauthenticated WebSocket upgrade to loopback gate | PASS | `401` |
| Unauthenticated HTTP through public Quick Tunnel | PASS | `401` in 87 ms |
| One-time ticket redeem (through tunnel) | PASS | `303` to `/`, `Set-Cookie` present, 168 ms |
| Authenticated HTTP to loopback gate → ttyd | PASS | `200`, 728,583 bytes, 10 ms |
| Authenticated WebSocket upgrade → ttyd | PASS | `101` |
| Authenticated WebSocket reconnect with same session cookie | PASS | `101` |
| Authenticated HTTP through public tunnel | PASS | `200`, 728,583 bytes, 95 ms |
| Authenticated WSS through public tunnel | PASS | `101` |
| 20 concurrent authenticated HTTP GETs through tunnel | PASS | 20/20 in 180 ms |
| Replay of consumed one-time ticket | PASS | `401` |
| Forged/invalid session cookie | PASS | `401` |

Notes:
- Gate logic is in `spike/gate/gate.mjs`; tests are in `spike/gate/selftest.mjs`. Ticket values are never printed, compared in constant time (SHA-256 + `timingSafeEqual`), consumed once, and exchanged for an opaque 256-bit in-memory session token sent as `HttpOnly; Path=/; SameSite=Lax; Secure; Max-Age=3600`. WebSocket upgrades are checked against the same session before proxying raw bytes.
- The 20-request load test is **light concurrency only**; no sustained soak, bandwidth, or large-payload test was run.
- WebSocket persistence was verified as upgrade + reconnect; a long-lived terminal session held open for minutes was **not** soak-tested.

## 3. Real GitHub OIDC claims

`spike/oidc/capture.mjs` requested a token with custom audience `quickos-spike` using the job's `ACTIONS_ID_TOKEN_REQUEST_URL`/`ACTIONS_ID_TOKEN_REQUEST_TOKEN` (token request took 270 ms). Only the allowlisted decoded claims below were printed/stored; the raw JWT was never logged.

```json
{
  "iss": "https://token.actions.githubusercontent.com",
  "aud": "quickos-spike",
  "sub": "repo:Utkarshchaudhary009@112180893/QuickOs@1503457316:ref:refs/heads/main",
  "repository": "Utkarshchaudhary009/QuickOs",
  "repository_id": "1503457316",
  "repository_owner": "Utkarshchaudhary009",
  "repository_owner_id": "112180893",
  "ref": "refs/heads/main",
  "workflow_ref": "Utkarshchaudhary009/QuickOs/.github/workflows/spike-runtime.yml@refs/heads/main",
  "job_workflow_ref": "Utkarshchaudhary009/QuickOs/.github/workflows/spike-runtime.yml@refs/heads/main",
  "event_name": "workflow_dispatch",
  "exp": 1797698338,
  "iat": 1797698038,
  "nbf": 1797697738,
  "jti": "71c77e97-78fb-4b81-9cac-60531fae401f",
  "sha": "843202967ecd8fc9f4da3affbd821ebc6a6d8276",
  "workflow_sha": "843202967ecd8fc9f4da3affbd821ebc6a6d8276",
  "job_workflow_sha": "843202967ecd8fc9f4da3affbd821ebc6a6d8276",
  "run_id": "50511700233",
  "run_number": "1",
  "actor": "Utkarshchaudhary009",
  "actor_id": "112180893",
  "runner_environment": "github-hosted"
}
```

- Token header: `alg=RS256`, `typ=JWT`, `kid=38826b17-6a30-5f9b-b169-8beb8202f723`.
- `exp`/`iat`/`nbf` converted: `iat=2026-12-19T16:33:58Z`, `exp=2026-12-19T16:38:58Z` (5-minute lifetime), `nbf=2026-12-19T16:28:58Z`.
- Validation contract (`spike/oidc/verify.mjs`) matched all expected values: issuer, custom `aud`, numeric `repository_id=1503457316` and `repository_owner_id=112180893`, `ref`, `workflow_ref`, `job_workflow_ref`, `event_name=workflow_dispatch`, time bounds, and `jti`. Result: `ok=true`, no errors/warnings.
- Unit tests (`node --test spike/oidc/verify.test.mjs`): **14/14 pass** covering valid, wrong audience, expired, future `iat`, wrong repo/owner IDs, wrong workflow ref, wrong ref, wrong event, PR event/ref rejection, missing/replayed `jti`, malformed tokens.
- **Not proven in Phase 0:** cryptographic signature verification against GitHub's JWKS and a durable `jti` replay store. The spike validates claim shape/values and in-memory replay only; both belong in the Phase 2 bootstrap service. The signature segment was intentionally not inspected or stored.

## 4. Quick Tunnel behavior

| Observation | Result |
|---|---|
| Boot → URL published (run 1 / run 2) | 3099 ms / 3357 ms |
| Boot → tunnel reachable at gate with 401 (run 1 / run 2) | 6237 ms / **18459 ms** |
| URL changes on cloudflared restart | **true** (two distinct `*.trycloudflare.com` hostnames) |
| Unauthenticated HTTP through tunnel | 401 |
| Authenticated HTTP + WebSocket (WSS) through tunnel | 200 / 101 |
| 20 concurrent authenticated GETs through tunnel | 20/20, 180 ms |

The second tunnel reached readiness much slower than the first (18.5 s), so edge/DNS readiness is variable even though URL publication is ~3 s. `cloudflared` emitted non-fatal warnings about ICMP proxy permissions and UDP buffer size; none blocked QUIC tunnel registration. Quick Tunnel has no SLA and the URL is destroyed when the job exits.

### Bounded soak/load through the public tunnel (run `50517901597`, gen 2)

Run behind the same gate topology with the minimal HTTP+WS loopback upstream (`spike/selfchain/serve.mjs`), authenticated with the one-time ticket → session cookie. Deliberately small and bounded (no stress/abuse):

| Test | Configuration | Result |
|---|---|---|
| Long-lived WSS connection | 1 connection held 60,002 ms, text frame every 2 s, server pings every 5 s | 30/30 frames echoed, 11 server pings answered, **0 drops, 0 reconnects, 0 errors**; RTT p50 **15 ms**, p95 **53 ms**, max 53 ms |
| Sustained authenticated load | 3 concurrent clients, 500 ms interval, 35 s | **211/211 HTTP 200**, 0 errors; latency p50 **38 ms**, p95 **53 ms**, max 85 ms |
| Periodic hold probes | Authenticated GET through tunnel every 5 s during the 180 s hold | gen 1 **35/35**, gen 2 **23/23** passed; p50 84/75 ms, p95 116/169 ms |
| External public probe loop | `/healthz` on both gates every 500 ms, 166 s | 332/332 successful, **0 failures**, max gap between successes **620 ms** |

No reconnects were needed, so reconnect-after-drop remains unproven through a real tunnel (the earlier same-cookie WS reconnect 101 and the local lifecycle drop/reconnect path cover the mechanics).

## 5. Self-chain overlap / handoff

### 5a. Local dry-run (baseline, not proof)

`spike/chain/handoff.mjs` simulates generation handoff with two local HTTP servers and a published state file (the stand-in for dashboard URL publication), probed every 20 ms:

| Scenario | Max gap between successful probes | Failures | Successor ready |
|---|---|---|---|
| Overlap (successor healthy, atomically switch pointer, drain predecessor 400 ms) | **23 ms** | 0 / 85 | 1 ms |
| Cold (stop predecessor, 150 ms pause, then start successor) | **182 ms** | 8 / 63 | 1 ms |

This is a local process/state-file simulation only; the real two-workflow proof below supersedes it.

### 5b. Real two-workflow self-chain (runs `50517812300` / `50517901597`)

**Design**

- Workflow `.github/workflows/spike-selfchain.yml` (`workflow_dispatch` inputs: `generation`, `hold_seconds`, `soak` choice; `run-name` includes generation/soak).
- Permissions: **`contents: write` only** (job log shows `Contents: write`, `Metadata: read`). It is used only to publish non-secret live state to the isolated `spike-state` branch. `spike-runtime.yml` keeps its original permissions and was not modified.
- Concurrency: `group: quickos-spike-selfchain-gen-${{ github.event.inputs.generation }}`, `cancel-in-progress: false`. Different generations are different groups and ran concurrently (verified by 156 s overlap). A duplicate dispatch of the same generation was not separately run; same-group serialization relies on documented GitHub concurrency semantics.
- Live state: `spike-state` is an orphan branch containing only `state/README.md` and per-generation immutable files `state/gen-<N>-{start,tunnel,healthy,done}.json`. Files are published via the GitHub Contents API with a unique path per phase (retries on conflict; no conflicts observed). Fields are limited to generation, phase, run IDs, timestamp, tunnel URL, timings, auth pass/fail, and soak summary — **never** tickets, cookies, session tokens, or OIDC tokens. The branch is public, same caveat as logs/artifacts.
- Topology: `cloudflared` → gate (`127.0.0.1:18081`) → minimal HTTP+WS echo upstream (`spike/selfchain/serve.mjs`, `127.0.0.1:17682`). The gate gained a non-sensitive `/healthz` endpoint returning gate liveness/generation/timestamp only (no upstream access) for external overlap probing; every other HTTP/WS path still requires a valid session. The ephemeral ticket is redeemed through the tunnel and the session cookie stays in process memory.
- External orchestrator: `spike/selfchain/orchestrate.mjs` (authenticated `GH_TOKEN`) dispatched gen 1, polled its live state URL, dispatched gen 2 while gen 1 was still holding, probed both public `/healthz` endpoints every 500 ms, checked external unauthenticated `/` → 401 for both, and waited for both runs to complete.

**Measured**

| Measurement | Gen 1 (predecessor, run `50517812300`) | Gen 2 (successor + soak, run `50517901597`) |
|---|---|---|
| Run created | 17:32:19Z | 17:33:08Z |
| Job script started | 17:32:30.375Z | 17:33:18.954Z |
| cloudflared URL published | 4,147 ms | 2,335 ms |
| Tunnel reached gate (unauth `/` → 401; `/healthz` → 200) | 31,089 ms | 5,688 ms |
| Healthy (auth checks passed, state published) | 17:33:05.876Z (35.2 s from script start; 46.9 s from run creation) | 17:33:28.725Z (9.5 s from script start; 20.7 s from run creation) |
| Hold end / state done | 17:36:05.588Z | 17:36:28.496Z |
| Authenticated gate checks | 8/8 PASS | 8/8 PASS |
| Workflow conclusion | success | success |

- **Dispatch → healthy:** gen 1 47.4 s (dispatch 17:32:18.440Z → published healthy 17:33:05.876Z); gen 2 20.7 s (dispatch 17:33:08.061Z → 17:33:28.725Z). Both are well under the 2 min stretch.
- **Overlap:** gen 2 was healthy at 17:33:28.725Z while gen 1 stayed alive until 17:36:05.588Z → published overlap **156,863 ms**. The external public probe observed gen 1 last healthy at 17:36:06.528Z and gen 2 first healthy at 17:33:30.088Z → observed overlap **156,440 ms**; gen 2 was healthy **156,440 ms before** predecessor loss (handoff delta **-156,440 ms**).
- **Continuous probe gap:** 332 ticks at 500 ms over 166,027 ms, **332 successes, 0 failures, max gap between successes 620 ms** (expected ~500 ms cadence + processing).
- **Auth boundary:** external unauthenticated `/` returned **401** for both URLs; `/healthz` returned 200 with matching generation. After gen 1 ended, gen 2 `/healthz` was 200 and unauthenticated `/` was 401 at 17:36:12.615Z.
- **Per-generation authenticated checks through its own tunnel** (ticket → cookie): unauth loopback HTTP 401, unauth tunnel HTTP 401, unauth loopback WS 401, unauth tunnel WS 401, auth loopback HTTP 200 with matching generation, auth tunnel HTTP 200, auth tunnel WSS 101 + echo, `/healthz` 200 with matching generation.
- **Combined generation span** (gen 1 healthy → gen 2 done): 202,620 ms. **Both runs** completed with conclusion `success`.
- **Not proven in this test:** workspace/state restore on the successor (each generation had a fresh runner workspace and no durable app state existed yet), duplicate same-generation concurrency, and stop/revoke beyond job end. Tunnel URLs died with their jobs.

### Interface candidate check: code-server v4.151.0 behind the gate (local loopback)

Downloaded the official `code-server-4.151.0-linux-amd64` tarball (~224 MB) and ran it behind the gate on loopback in the proven topology:
`code-server --auth none --bind-addr 127.0.0.1:<port> --user-data-dir <tmp> --trusted-origins '*.trycloudflare.com'`.

| Check | Result |
|---|---|
| `/healthz` readiness | **200 in 343–446 ms** |
| RSS after startup | **~76–78 MB** |
| Unauthenticated `/` through gate | **401** (HTTP and WS) |
| Ticket redeem | **303** → cookie |
| Authenticated `/` through gate | **200**, 5,742-byte workbench HTML |
| WS `/healthz` through gate | **101** + health event |
| WS `/` with tunnel-like `Origin: https://spike-test.trycloudflare.com` | **101** only with `--trusted-origins '*.trycloudflare.com'`; evil `Origin: https://evil.example` → **403**; no `Origin` → 101 |

The `--trusted-origins` flag is required because the gate rewrites upstream `Host`; scope it to the exact tunnel host in production. This check was loopback-only (not through a public tunnel, and WS upgrades were checked rather than a full editor session). T3 Code v0.1.17 was not run. For comparison, boot→gated service in the self-chain runs was 5.7–31.1 s, dominated by cloudflared/tunnel readiness rather than the local service (code-server sub-second to `/healthz`; ttyd job-start→ready was ~11.2 s including runner setup).

## 6. Failures / iterations

- One local pre-flight run hit a port conflict: a pre-existing `ttyd` on `127.0.0.1:7681` answered while our ttyd failed to bind. Fixed by moving defaults to `17681`/`18080` and adding process-liveness checks before trusting readiness.
- The first GitHub Actions run (`50511700233`) succeeded on the first attempt. No GitHub permission/policy block occurred, and `workflow_dispatch` worked from `main` with the workflow file committed there.
- The external orchestrator's first two attempts returned HTTP 404 because the ambient `GITHUB_REPOSITORY` env on this runner points at another repository (`Utkarshchaudhary009/tubelens`). Fixed by using an explicit `ORCH_REPO` default of `Utkarshchaudhary009/QuickOs`; those failed attempts did not create runs.
- Tunnel readiness was variable again: gen 1 took 31.1 s from cloudflared start to gate reachability, gen 2 took 5.7 s (URL publication itself was 4.1 s / 2.3 s).
- The `spike-state` Contents API writes needed no manual conflict recovery; all 8 state commits (4 per generation) succeeded on the first attempt while the two runs overlapped.

## 7. Decisions and open items

| Topic | Status | Notes / evidence |
|---|---|---|
| Dedicated private test repo/account | **Not done — user-directed exception / accepted risk** | The user explicitly directed work "in this repo only" (public `Utkarshchaudhary009/QuickOs`). This is a deliberate risk acceptance, not an accidental miss. Public logs/artifacts/state branch are world-readable; secret scans were clean. Revisit/move to a private test repo before design-partner use. |
| Default interface (T3 Code v0.1.17 vs code-server v4.151.0) | **Decided: code-server v4.151.0 for Phase 5 MVP** (T3 Code untested alternative) | Locally tested code-server 4.151.0 behind the gate (`--auth none`, loopback only, `--trusted-origins '*.trycloudflare.com'`): HTTP `/` 200 (workbench) and WebSocket 101 on `/healthz` (message round trip) and `/` with tunnel-like Origin; evil Origin got 403; unauth HTTP/WS got 401; `/healthz` ready in **343–446 ms**, RSS **~76–78 MB**. The trusted-origins flag is needed because the gate rewrites `Host` to upstream. Not run through the public tunnel, but gate/tunnel HTTP+WS is already proven. T3 Code v0.1.17 (agent control-plane UI, ~190 MB Linux x64 asset per its release page) was **not** run behind the gate; its startup/origin/WS/auth behavior remains open. |
| Repo-connect path | **Decided: manual workflow copy for MVP** | Least privilege: workflow files require `workflows` write to commit via `GITHUB_TOKEN`/a GitHub App, while the runtime job needs only `contents: read` + `id-token: write` (plus scoped `contents: write` only in this self-chain spike). Manual copy avoids granting Workflows write and avoids an App install/revoke lifecycle for the MVP. GitHub App auto-commit stays a later option if onboarding friction justifies the permission; not tested end-to-end. |
| Persistence (artifacts/cache vs R2 + restic) | **Decided: plan R2 + restic next; comparison not executed** | No R2 credentials exist in this environment, so nothing was faked. Observed: runner workspaces are ephemeral per job and the tunnel URL changes on restart; artifacts upload only at step end and have 7-day retention (not a live restore mechanism); cross-run cache restore was not tested. Next experiment: with test-only R2 credentials, run a bounded restic backup → fresh-runner restore drill and compare with an artifacts/cache restore; measure RTO and verify integrity. |
| OIDC pinning contract | **Proposed** | Pin custom `aud`, numeric `repository_id` and `repository_owner_id`, `ref`, `workflow_ref`, `job_workflow_ref`, and allowlisted `event_name`; reject PR/fork refs; enforce short `exp`, clock skew, and one-time `jti`. Add JWKS signature verification + durable replay store in Phase 2. |
| Real self-chain overlap | **Proven (spike scope)** | Runs `50517812300` / `50517901597`: 156,440 ms observed overlap, 0/332 external probe failures, 620 ms max probe gap, successor healthy and authenticated before predecessor exit. Limitations listed in §5b. |

## 8. Exit gate G0 assessment

| Gate | Status |
|---|---|
| Dispatch → gated UI reachable in < 3 min (stretch < 2) | **PASS** — 28.4 s (runtime spike), 47.4 s (self-chain gen 1), 20.7 s (self-chain gen 2) |
| Gate rejects unauthenticated HTTP and WebSocket | **PASS** — 401 on loopback and through tunnel, HTTP and WS (runtime self-tests + both self-chain generations + external checks) |
| OIDC sample captured and matched expected claims | **PASS for claim contract** — real token claims validated; JWKS signature check deferred to Phase 2 |
| Self-chain overlap handoff gap measured (< 2 min goal) | **PASS** — real two-workflow overlap 156,440 ms observed; continuous probe max gap 620 ms, 0 failures |
| No secrets in logs or tunnel output | **PASS** — secret-pattern scan clean on both self-chain run logs, artifacts, and `spike-state`; no ticket/cookie/JWT/token patterns; ticket deleted before upload; public-repo caveat noted |
| GitHub blocks/restricts workflow | **No block observed** — all dispatches succeeded; scoped `contents: write` worked for `spike-state` |

**G0 status: PASS with documented caveats.** Phase 0 proves the Actions runtime, least-privilege dispatch, OIDC claim shape, loopback+gate topology, Quick Tunnel HTTP/WSS path, real two-workflow self-chain overlap, bounded soak/load behavior, and a gate-compatible default UI choice (code-server). Remaining caveats: OIDC JWKS signature verification + durable replay store belong to Phase 2; T3 Code, same-generation concurrency conflict, reconnect-after-drop, and R2/restic restore were not tested; the public-repo exception was user-directed.
