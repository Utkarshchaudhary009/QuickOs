# Phase 0 — Runtime Proof experiments

Executed 2026-12-19 in `Utkarshchaudhary009/QuickOs`.

- **Workflow:** `.github/workflows/spike-runtime.yml` (`workflow_dispatch`)
- **Run:** [50511700233](https://github.com/Utkarshchaudhary009/QuickOs/actions/runs/50511700233) — conclusion **success**
- **Commit:** `843202967ecd8fc9f4da3affbd821ebc6a6d8276`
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

## 5. Self-chain overlap / handoff dry-run

`spike/chain/handoff.mjs` simulates generation handoff with two local HTTP servers and a published state file (the stand-in for dashboard URL publication), probed every 20 ms:

| Scenario | Max gap between successful probes | Failures | Successor ready |
|---|---|---|---|
| Overlap (successor healthy, atomically switch pointer, drain predecessor 400 ms) | **23 ms** | 0 / 85 | 1 ms |
| Cold (stop predecessor, 150 ms pause, then start successor) | **182 ms** | 8 / 63 | 1 ms |

**Honest limitation:** this is a local process/state-file simulation, not a real two-workflow self-chain. Not yet tested: per-machine+generation concurrency group, real second `workflow_dispatch`, restoring workspace/state, publishing a new Quick Tunnel URL to a dashboard, keeping predecessor alive for real handoff, and stop/revoke. The overlap numbers show the mechanics are fast enough (< 2 min goal) but **do not close the real self-chain proof**.

## 6. Failures / iterations

- One local pre-flight run hit a port conflict: a pre-existing `ttyd` on `127.0.0.1:7681` answered while our ttyd failed to bind. Fixed by moving defaults to `17681`/`18080` and adding process-liveness checks before trusting readiness.
- The first GitHub Actions run (`50511700233`) succeeded on the first attempt. No GitHub permission/policy block occurred, and `workflow_dispatch` worked from `main` with the workflow file committed there.

## 7. Decisions and open items

| Topic | Status | Notes / evidence |
|---|---|---|
| Dedicated private test repo/account | **Open** | Ran in public `Utkarshchaudhary009/QuickOs` as instructed. Public logs/artifacts are world-readable; no secrets were emitted, but a private repo is still recommended before broader testing. |
| Default interface (T3 Code v0.1.17 vs code-server v4.151.0) | **Open** | Only ttyd was tested, for speed. The gate/tunnel pattern is UI-agnostic (HTTP + WS upgrades proven), but neither UI was run behind it. Next step: prototype both behind the gate and compare startup time, auth/cookie handling, WS behavior, and memory. |
| Repo-connect path | **Open (provisional recommendation)** | The spike ran with `contents: read` + `id-token: write` and did not need Workflows write. Committing workflow files with the default token would require Workflows permission, which this least-privilege job lacks. Recommendation: start with manual workflow copy, keep GitHub App auto-commit as an option if it needs explicit `workflows` permission and install/revoke lifecycle. Not yet tested end-to-end. |
| Persistence (artifacts/cache vs R2 + restic) | **Open (provisional recommendation)** | Runner workspace is ephemeral and the tunnel URL changed on restart. Artifacts/cache have retention limits and no live restore semantics; R2 + restic is the likely durable option. No restore/compare experiment was run yet. |
| OIDC pinning contract | **Proposed** | Pin custom `aud`, numeric `repository_id` and `repository_owner_id`, `ref`, `workflow_ref`, `job_workflow_ref`, and allowlisted `event_name`; reject PR/fork refs; enforce short `exp`, clock skew, and one-time `jti`. Add JWKS signature verification + durable replay store in Phase 2. |
| Real self-chain overlap | **Open** | Local simulation measured 23 ms max gap; real two-workflow/tunnel handoff still to be proven. |

## 8. Exit gate G0 assessment

| Gate | Status |
|---|---|
| Dispatch → gated UI reachable in < 3 min (stretch < 2) | **PASS** — ~28.4 s end-to-end, ~17.4 s from job start |
| Gate rejects unauthenticated HTTP and WebSocket | **PASS** — 401 on loopback and through tunnel, HTTP and WS |
| OIDC sample captured and matched expected claims | **PASS for claim contract** — real token claims validated; JWKS signature check deferred to Phase 2 |
| Self-chain overlap handoff gap measured (< 2 min goal) | **PARTIAL** — local simulation 23 ms overlap / 182 ms cold; real self-chain unproven |
| No secrets in logs or tunnel output | **PASS** — no ticket/cookie/JWT/token patterns in logs/artifacts; ticket deleted before upload; public-repo caveat noted |
| GitHub blocks/restricts workflow | **No block observed** — run succeeded on first attempt |

Phase 0 proves the Actions runtime, least-privilege dispatch, OIDC claim shape, loopback+gate topology, and Quick Tunnel HTTP/WSS path. It does **not** fully close G0 because the real self-chain overlap test and the three open architecture decisions remain.
