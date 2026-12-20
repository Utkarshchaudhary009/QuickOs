# TODO/execute.md — current task

> One task at a time. Finish, verify, and merge the current task's PR before
> starting the next. Plan (phases/tasks/gates/stack): `plan.md`.

## Current: Task 2.1 — OIDC replay table (Phase 2)

**Goal:** Add the service-role-only `oidc_replays` table for one-time GitHub
OIDC `jti` replay protection.

**Branch:** `feat/p2-01-replay-table` off up-to-date `main` (do not start
until Task 1.8 is merged).

- [ ] Add a migration for `oidc_replays`: `jti text primary key`,
      `expires_at timestamptz not null`, `created_at timestamptz not null
      default now()`, `check (expires_at > created_at)`, and an index on
      `expires_at`.
- [ ] Enable RLS with no client policies; revoke `anon`/`authenticated` and
      grant `service_role`.
- [ ] Add pgTAP coverage: service-role insert works, duplicate `jti` fails,
      client select/insert denied.
- [ ] Verify `bunx supabase db reset` and `bunx supabase test db`.
- [ ] Run all gates: `bun run lint`, `bun run typecheck`, `bun test`,
      `bun run build`.
- [ ] Spawn a fresh read-only bug-hunt subagent on the diff; fix reproduced
      findings, dismiss false positives in writing, and note unavailable-model
      fallbacks.
- [ ] Open a non-draft PR with problem, fix, and `Verification:` evidence;
      update this file to Task 2.2 and tick Task 2.1 in `plan.md` before merge.
- [ ] Babysit only checks/comments newer than the last push; verify/fix real
      findings; dismiss false positives in writing.
- [ ] Merge when required checks are green and findings are resolved.

**Out of scope:** cleanup job, route, token issuance.

**Done when:** migration and pgTAP are green, all gates pass, the PR is
merged, Task 2.1 is ticked in `plan.md`, and this file points to Task 2.2.

## Next

1. Task 2.2 — Short-lived machine tokens.
2. Full Phase 2 plan: `plan.md`.
