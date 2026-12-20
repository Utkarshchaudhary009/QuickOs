# TODO/execute.md — current task

> One task at a time. Finish, verify, and merge the current task's PR before
> starting the next. Plan (phases/tasks/gates/stack): `plan.md`.

## Current: Task 2.3 — GitHub OIDC verifier (Phase 2)

**Goal:** Add `src/lib/oidc/github-oidc.ts` to fetch and cache GitHub Actions
JWKS and verify GitHub OIDC bootstrap JWTs with typed claims and errors.

**Branch:** `feat/p2-03-oidc-verifier` off up-to-date `main` (do not start
until Task 2.2 is merged).

- [ ] Add `jose` (pinned version) and implement
      `src/lib/oidc/github-oidc.ts`:
      - Fetch JWKS from
        `https://token.actions.githubusercontent.com/.well-known/jwks`,
        cache it with a TTL, select keys by `kid`, and refetch once on an
        unknown `kid`.
      - Verify RS256, `iss`, `aud` from `QUICKOS_OIDC_AUDIENCE` (default
        `quickos-bootstrap`), `exp`, `nbf`, and `iat` with small leeway.
      - Check `repository` and `workflow_ref` exact matches and `sub` prefix
        `repo:<repository>:`.
      - Return typed claims (`jti`, `repository`, `workflow_ref`, `sub`,
        `exp`) and typed errors. Never log the token or JWT.
- [ ] Add unit tests with fixture keys/JWKS covering valid tokens, expired,
      future `nbf`/`iat`, wrong `iss`/`aud`/repo/workflow/sub, unknown `kid`,
      bad signature, malformed tokens, and missing claims.
- [ ] Verify `bun test` and all four gates: `bun run lint`,
      `bun run typecheck`, `bun test`, `bun run build`.
- [ ] Spawn a fresh read-only bug-hunt subagent on the diff; fix reproduced
      findings, dismiss false positives in writing, and note unavailable-model
      fallbacks.
- [ ] Open a non-draft PR with problem, fix, and `Verification:` evidence;
      update this file to Task 2.4 and tick Task 2.3 in `plan.md` before merge.
- [ ] Babysit only checks/comments newer than the last push; verify/fix real
      findings; dismiss false positives in writing.
- [ ] Merge when required checks are green and findings are resolved.

**Out of scope:** route, database, UI.

**Done when:** the verifier and its matrix are covered by unit tests, all
gates pass, the PR is merged, Task 2.3 is ticked in `plan.md`, and this file
points to Task 2.4.

## Next

1. Task 2.4 — `POST /api/bootstrap`.
2. Full Phase 2 plan: `plan.md`.
