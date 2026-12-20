# TODO/execute.md — current task

> One task at a time. Finish, verify, and merge the current task's PR before
> starting the next. Plan (phases/tasks/gates/stack): `plan.md`.

## Current: Task 2.5 — Replay race + full G2 matrix (Phase 2)

**Goal:** Prove the bootstrap path under concurrent replay and cover the full
G2 matrix in one automated test suite against the route and database.

**Branch:** `feat/p2-05-g2-matrix` off up-to-date `main` (do not start until
Task 2.4 is merged).

- [ ] Add an integration test that fires 10 concurrent requests with the same
      `jti` against the route/DB and asserts exactly one 200, the remaining
      nine 401s, and exactly one token row.
- [ ] Automate the full G2 matrix in one test file/script covering the valid
      and failure cases: missing/malformed/multiple auth, oversized body,
      expired/wrong aud/repo/workflow/malformed token, zero/multiple/revoked
      machines, replay, and valid issuance.
- [ ] Ensure the matrix runs deterministically without a live GitHub OIDC
      token or deployment.
- [ ] Run the matrix and show the concurrent result plus the full pass/fail
      table.
- [ ] Verify `bunx supabase db reset`, `bunx supabase test db`, and all four
      gates: `bun run lint`, `bun run typecheck`, `bun test`, `bun run build`.
- [ ] Spawn a fresh read-only bug-hunt subagent on the diff; fix reproduced
      findings, dismiss false positives in writing, and note unavailable-model
      fallbacks.
- [ ] Open a non-draft PR with problem, fix, and `Verification:` evidence;
      update this file to Task 2.6 and tick Task 2.5 in `plan.md` before merge.
- [ ] Babysit only checks/comments newer than the last push; verify/fix real
      findings; dismiss false positives in writing.
- [ ] Merge when required checks are green and findings are resolved.

**Out of scope:** live GitHub OIDC token, deployment, rate limiting.

**Done when:** the concurrent replay result and full matrix pass are recorded,
all gates are green, the PR is merged, Task 2.5 is ticked in `plan.md`, and
this file points to Task 2.6.

## Next

1. Task 2.6 — G2 verification + live proof.
2. Full Phase 2 plan: `plan.md`.
