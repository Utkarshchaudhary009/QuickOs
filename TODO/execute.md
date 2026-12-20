# TODO/execute.md — current task

> One task at a time. Finish, verify, and merge the current task's PR before
> starting the next. Plan (phases/tasks/gates/stack): `plan.md`.

## Current: Task 2.2 — Short-lived machine tokens (Phase 2)

**Goal:** Add service-role-only `machine_tokens` storage and the
`bootstrap-token` module for 32-byte random opaque tokens stored as SHA-256
hashes with a 5-minute TTL and expiry/revocation checks.

**Branch:** `feat/p2-02-machine-tokens` off up-to-date `main` (do not start
until Task 2.1 is merged).

- [ ] Add a migration for `machine_tokens`: `id uuid primary key default
      gen_random_uuid()`, `machine_id uuid not null references
      public.machines(id) on delete cascade`, `token_hash text not null
      unique`, `issued_at timestamptz not null default now()`, `expires_at
      timestamptz not null`, `revoked_at timestamptz null`, `last_used_at
      timestamptz null`, `check (expires_at > issued_at)`; add indexes; enable
      RLS with no client policies; revoke all privileges on the table from
      `public`/`anon`/`authenticated`/`service_role`, then grant only `select,
      insert, update` to `service_role`.
- [ ] Add `src/lib/tokens/bootstrap-token.ts`: issue a 32-byte random opaque
      token, store only its SHA-256 hash, use a 5-minute TTL, verify hash +
      expiry + per-token revoke + machine revoke, and support per-token
      revoke. No long-lived tokens.
- [ ] Add unit tests for issue/hash/verify/expiry/revoke/machine-revoked/
      wrong-token and pgTAP coverage proving service-role-only access.
- [ ] Verify `bunx supabase db reset`, `bunx supabase test db`, and all four
      gates: `bun run lint`, `bun run typecheck`, `bun test`, `bun run build`.
- [ ] Spawn a fresh read-only bug-hunt subagent on the diff; fix reproduced
      findings, dismiss false positives in writing, and note unavailable-model
      fallbacks.
- [ ] Open a non-draft PR with problem, fix, and `Verification:` evidence;
      update this file to Task 2.3 and tick Task 2.2 in `plan.md` before merge.
- [ ] Babysit only checks/comments newer than the last push; verify/fix real
      findings; dismiss false positives in writing.
- [ ] Merge when required checks are green and findings are resolved.

**Out of scope:** OIDC verifier, route, cleanup job.

**Done when:** storage and module behavior are covered by unit and pgTAP
tests, all gates pass, the PR is merged, Task 2.2 is ticked in `plan.md`, and
this file points to Task 2.3.

## Next

1. Task 2.3 — GitHub OIDC verifier.
2. Full Phase 2 plan: `plan.md`.
