# Phase 0 threat memo — gated Quick Tunnel on a GitHub Actions runner

Scope: throwaway/private prototype only. No real customer credentials, no
production data, no public launch. The spike ran in a **public** GitHub repo
with `workflow_dispatch`, `contents: read`, `id-token: write`, and
`actions: write` (`actions: write` unused in Phase 0).

## Assets at risk

- Interactive shell / terminal session running as the runner user.
- Repository credentials available on the runner (checkout token/header, OIDC
  request token, any env or workspace files).
- One-time access ticket and session cookie.
- Quick Tunnel hostname (capability URL) and tunnel traffic.
- OIDC claims/contract used later for bootstrap.

## Trust boundary

```
Internet → Cloudflare Quick Tunnel edge → cloudflared (local) → origin gate
         (127.0.0.1:18080, requires session) → ttyd (127.0.0.1:17681) → shell
```

- Only `cloudflared` talks to the internet; ttyd and the gate bind `127.0.0.1`.
- The tunnel target is the gate, never ttyd. There is no alternate direct path
  from the tunnel to ttyd.
- The gate is the **only** authentication boundary. If it fails open or the
  session token leaks, the shell is exposed.

## Origin gate

Implemented in `spike/gate/gate.mjs`.

- Every HTTP request and every WebSocket `upgrade` is checked. Missing/invalid
  session → `401` before any upstream connection (verified on loopback and via
  tunnel; WS included).
- Ticket comparison is constant-time (SHA-256 + `timingSafeEqual`).
- Sessions are random 256-bit opaque tokens held only in memory (max 64, 1 h
  TTL); restarting the process invalidates all sessions.
- Proxying rewrites the upstream `Host`; the gate does not log query strings,
  cookies, or ticket values. Logs include method, pathname, status, duration.
- Residual risks / Phase 1+ requirements:
  - No rate limiting or lockout yet; add per-IP/global limits on redeem and
    upgrade attempts.
  - No origin/CSRF check on WebSocket upgrade and no explicit `Origin` allowlist;
    add for the production gate.
  - No persistent audit trail or session revocation API beyond process exit.
  - Single ticket per process is sufficient for the spike; production should
    support short-lived, single-use tickets per user/session and a bounded store.
  - ttyd (and later T3 Code/code-server) runs as the runner user with access to
    the workspace. `actions/checkout` persisted auth in `.git/config` by default
    in this spike, and Actions also exposes the OIDC request token to job steps.
    Gate compromise could therefore reach repo/OIDC credentials. For production:
    do not persist checkout credentials, run the service as a dedicated
    low-privilege user, strip token-bearing env, and isolate workspace secrets.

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
  - No secret values in logs was verified by pattern scan of the run log and
    artifacts (no JWT, PAT, ticket, or session-cookie patterns found).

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
  appears in public-run logs/artifacts in this repo. Keep run artifacts private
  or treat URLs as burned after the run; the spike's URLs die with the job.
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
- The ticket file is removed before upload and excluded by `.gitignore`
  (`spike/.run/`). Do not commit `.run/`, logs, env files, or real secrets.
- Recommended before design-partner use: move to a private repo/account, shorten
  artifact retention, and add an automated pre-upload secret scan.
