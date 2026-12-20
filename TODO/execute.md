# TODO/execute.md — current task

> One task at a time. Finish, verify, and merge the current task's PR before
> starting the next. Plan (phases/tasks/gates/stack): `plan.md`.

## Current: Task 2.4 — POST /api/bootstrap (Phase 2)

**Goal:** Add `src/app/api/bootstrap/route.ts` (Node runtime, POST only,
outside Clerk-protected matchers) using the GitHub OIDC verifier and an
atomic service-role database function to issue a short-lived machine token.

**Branch:** `feat/p2-04-bootstrap-route` off up-to-date `main` (do not start
until Task 2.3 is merged).

- [ ] Add `src/app/api/bootstrap/route.ts`, Node runtime, POST only; keep it
      outside Clerk-protected matchers; it uses GitHub OIDC only.
- [ ] Require a Bearer GitHub OIDC JWT only; missing/malformed/multiple
      authorization values return a generic 401. Reject bodies over 1 KiB.
- [ ] Verify the token with the Task 2.3 verifier; require exactly one
      non-revoked machine matching `repo_full_name` + `workflow_ref` (0 or >1
      returns 401).
- [ ] Atomically record `jti` in `oidc_replays` and issue a hashed 5-minute
      token via a service-role-only DB function (`issue_bootstrap_token`,
      `security definer`, fixed `search_path`) that re-checks the machine is
      not revoked. A unique `jti` violation returns 401.
- [ ] Return `{ token, expires_at }` with `Cache-Control: no-store`; never log
      tokens or JWTs. Rate limiting is out of scope.
- [ ] Add route tests with mocked verifier/DB covering the matrix: valid →
      200; expired/wrong aud/repo/workflow/replay/revoked/malformed → 401;
      missing/multiple auth, oversized body, multiple/zero matching machines,
      already-replayed `jti`; assert no token/JWT in logs.
- [ ] Add integration/pgTAP coverage for the DB function as needed and verify
      `bunx supabase db reset`, `bunx supabase test db`, and all four gates:
      `bun run lint`, `bun run typecheck`, `bun test`, `bun run build`.
- [ ] Spawn a fresh read-only bug-hunt subagent on the diff; fix reproduced
      findings, dismiss false positives in writing, and note unavailable-model
      fallbacks.
- [ ] Open a non-draft PR with problem, fix, and `Verification:` evidence;
      update this file to Task 2.5 and tick Task 2.4 in `plan.md` before merge.
- [ ] Babysit only checks/comments newer than the last push; verify/fix real
      findings; dismiss false positives in writing.
- [ ] Merge when required checks are green and findings are resolved.

**Out of scope:** UI, env broker, rate limiting, live workflow.

**Done when:** the route matrix and atomic issuance behavior are covered by
tests, all gates pass, the PR is merged, Task 2.4 is ticked in `plan.md`, and
this file points to Task 2.5.

## Next

1. Task 2.5 — Replay race + full G2 matrix.
2. Full Phase 2 plan: `plan.md`.
