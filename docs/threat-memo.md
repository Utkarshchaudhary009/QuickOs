# Phase 0 threat memo — gated Quick Tunnel on a GitHub Actions runner

Scope: throwaway/private prototype only. No real customer credentials, no
production data, no public launch. The spike ran in a **public** GitHub repo.
The original runtime spike used `workflow_dispatch`, `contents: read`,
`id-token: write`, and `actions: write` (`actions: write` unused). The later
self-chain workflow (`spike-selfchain.yml`) is separate and uses
`workflow_dispatch` plus **`contents: write` only** (job log:
`Contents: write`, `Metadata: read`) to publish non-secret live state to the
isolated `spike-state` branch; `spike-runtime.yml` permissions were not grown.
A dedicated private test repo was **not** created because the user directed
work in this public repo only — an explicit risk acceptance, revisited below.

## Assets at risk

- Interactive shell / terminal session running as the runner user.
- Repository credentials available on the runner (checkout token/header, OIDC
  request token, any env or workspace files).
- One-time access ticket and session cookie.
- Quick Tunnel hostname (capability URL) and tunnel traffic.
- OIDC claims/contract used later for bootstrap.
- `spike-state` branch contents (published tunnel URLs, generation, phases,
  timings, auth booleans, soak summaries — intentionally non-secret and public).

## Trust boundary

```
Internet → Cloudflare Quick Tunnel edge → cloudflared (local) → origin gate
         (127.0.0.1:18081; session required except /healthz) → loopback upstream
```

- The self-chain runs used a minimal HTTP+WS echo upstream
  (`spike/selfchain/serve.mjs`) as a stand-in for the product service; the
  runtime spike used ttyd. code-server v4.151.0 was separately tested behind the
  gate on loopback.
- Only `cloudflared` talks to the internet; the gate and upstream bind
  `127.0.0.1`. The tunnel target is the gate, never the upstream.
- The gate is the **only** authentication boundary. If it fails open or the
  session token leaks, the upstream is exposed. This is especially important
  for code-server, which must run with `--auth none` bound to loopback behind
  the gate (never exposed directly).

## Origin gate

Implemented in `spike/gate/gate.mjs`.

- Every HTTP request and WebSocket `upgrade` is checked except the explicit
  unauthenticated liveness endpoint `GET /healthz`. `/healthz` returns only
  `{ok, service, generation, ts}` and never contacts the upstream. Everything
  else, including `/` and WS upgrades, requires a session; missing/invalid
  session → `401` before any upstream connection (verified on loopback and via
  tunnel, HTTP and WS).
- Ticket comparison is constant-time (SHA-256 + `timingSafeEqual`).
- Sessions are random 256-bit opaque tokens held only in memory (max 64, 1 h
  TTL); restarting the process invalidates all sessions.
- Proxying rewrites the upstream `Host` to the upstream bind address; the gate
  does not log query strings, cookies, or ticket values. Logs include method,
  pathname, status, duration.
- **code-server origin finding:** because the gate rewrites `Host`, code-server's
  Host/origin check rejected WebSocket upgrades from the tunnel hostname until
  launched with `--trusted-origins '*.trycloudflare.com'` (evil origin rejected
  `403`; no-origin `101`). A broad wildcard is tolerable only for ephemeral
  random tunnel hosts; production should scope trusted origins to the exact
  hostname or preserve Host plus an explicit gate-level origin allowlist.
- Residual risks / Phase 1+ requirements:
  - No rate limiting or lockout yet; add per-IP/global limits on redeem and
    upgrade attempts.
  - No origin/CSRF check on WebSocket upgrade and no explicit `Origin` allowlist
    at the gate; code-server has its own check, but the production gate needs
    one too. Unauthenticated `/healthz` is intentionally non-sensitive; remove
    it or keep it behind an internal path in production if liveness disclosure
    is undesirable.
  - No persistent audit trail or session revocation API beyond process exit.
  - Single ticket per process is sufficient for the spike; production should
    support short-lived, single-use tickets per user/session and a bounded store.
  - The upstream (ttyd, code-server, or later T3 Code) runs as the runner user
    with access to the workspace. `actions/checkout` persisted auth in
    `.git/config` by default in this spike, and Actions also exposes the OIDC
    request token to job steps. Gate compromise could therefore reach
    repo/OIDC credentials. For production: do not persist checkout credentials,
    run the service as a dedicated low-privilege user, strip token-bearing env,
    and isolate workspace secrets.

## Ticket and cookie handling

- Ticket: 32 random bytes (base64url), generated ephemerally per run into a
  `0600` file (`spike/gate/mkticket.mjs`), never printed, consumed once on
  successful redeem, and deleted before artifact upload.
- Browser flow: `GET /?ticket=...` → `303 /` + `Set-Cookie` with `HttpOnly`,
  `Path=/`, `SameSite=Lax`, `Secure`, `Max-Age=3600`. The ticket is stripped
  from the redirect.
- Residual risks:
  - A ticket in the query string can appear in Cloudflare edge/request logs,
    browser history, or intermediary logs. Single-use + short lifetime limits
    reuse, but production should prefer a `POST`/form or short code exchange and
    avoid long-lived links. Treat the ticket as a credential.
  - `SameSite=Lax` reduces CSRF but is not a complete CSRF story; add explicit
    origin checks and possibly `__Host-` cookie prefix in production.
  - Cookies are in-memory only: no cross-instance sharing, no explicit logout
    endpoint in the spike (process exit/restart revokes).
  - No secret values in logs/state was verified by pattern scan of both
    self-chain run logs, artifacts, and the `spike-state` branch (no JWT, PAT,
    ticket, or session-cookie patterns found in the self-chain evidence; the
    original run scan was also clean).

## OIDC claim pinning expectations

- Request a **custom audience** (`quickos-spike` in the spike) so tokens minted
  for other services cannot be replayed.
- Validate real claims against pinned expected values: `iss`, custom `aud`,
  numeric `repository_id`, `repository_owner_id`, `ref`, `workflow_ref`,
  `job_workflow_ref` (pinned workflow path + ref), `event_name` allowlist
  (`workflow_dispatch`), `exp`/`iat`/`nbf` with small clock skew, and non-empty
  `jti`.
- Reject pull-request events (`pull_request`, `pull_request_target`) and
  `refs/pull/...` refs, and do not trust fork refs; pin numeric repo/owner IDs
  rather than names alone.
- Enforce one-time `jti` with a durable replay store and short token lifetime
  (GitHub issued a 5-minute token in the spike). The spike only has an
  in-memory `seenJti` unit-test path.
- **Not implemented in Phase 0:** cryptographic signature verification against
  GitHub's JWKS. Phase 2 must verify RS256 signatures with the `kid` before
  trusting claims, and must not log raw JWTs (allowlist decoded claims only).
- Never log `ACTIONS_ID_TOKEN_REQUEST_TOKEN`, raw OIDC JWT, or session cookies.

## Quick Tunnel exposure and ToS risk

- Quick Tunnel is **public to anyone with the hostname**. The origin auth gate
  is mandatory and the service must stay on loopback.
- The hostname is a de facto capability: it is unauthenticated at Cloudflare and
  appears in public-run logs/artifacts and the public `spike-state` branch in
  this repo. Keep run artifacts private or treat URLs as burned after the run;
  the spike's URLs die with the job. The self-chain publishes tunnel URLs to
  `spike-state` so an external orchestrator can probe and dispatch the successor;
  this is a deliberate capability-URL disclosure to test overlap.
- Cloudflare terminates TLS at its edge, so traffic between Cloudflare and the
  local `cloudflared` is encrypted but Cloudflare can see tunneled content.
  Local `cloudflared → gate → ttyd` is loopback plaintext. Do not tunnel
  terminal content that must be confidential from Cloudflare without an
  end-to-end encrypted layer.
- Quick Tunnels are intended for testing/development: no SLA, random hostnames
  on restart, rate limits, and possible Cloudflare policy/ToS restrictions or
  blocking for persistent/abusive use. **ToS-risk acknowledged:** do not build
  production availability on Quick Tunnel; plan a named tunnel/own edge or a
  portable non-Actions fallback (Phase 9) if restrictions appear.
- No DDoS/abuse protection on the gate itself beyond Cloudflare's edge; an
  attacker with the URL can still hit the gate with unauthenticated requests.

## Logging / artifact hygiene

- Run logs and artifacts are public because the repository is public. Only
  non-secret claim samples and ephemeral tunnel state were uploaded.
- `spike-state` is a separate public orphan branch with only
  `state/README.md` and per-generation `state/gen-<N>-{start,tunnel,healthy,done}.json`
  files (generation, phase, run IDs, timestamp, tunnel URL, timings, auth
  pass/fail, bounded soak summary). No tickets, cookies, session tokens, OIDC
  tokens, or environment values are written there. The workflow's scope is
  `contents: write` only; no other workflow received that permission.
- The ticket file is removed before upload and excluded by `.gitignore`
  (`spike/.run/`). Do not commit `.run/`, logs, env files, or real secrets.
- Bounded soak/load tests were deliberately small (60 s single WSS, 35 s with
  3 × 500 ms clients = 211 requests, 500 ms external health probes for ~166 s)
  to prove persistence/overlap without abuse or material cost.
- Recommended before design-partner use: move to a private repo/account, shorten
  artifact retention, and add an automated pre-upload secret scan. The
  public-repo exception here was user-directed and is not a template for
  production.
