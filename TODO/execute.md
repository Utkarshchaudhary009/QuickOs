# TODO/execute.md — current task

> One task at a time. Finish, verify, and merge the current task's PR before
> starting the next. Plan (phases/tasks/gates/stack): `plan.md`.

## Current: Task 1.8 — G1 verification (Phase 1)

**Goal:** Prove Phase 1 exit gate G1 end to end: Clerk + Supabase
schema/RLS/pgTAP green; 0 cross-tenant access; client writes denied; machine
state machine + kill switch working; audit rows recorded.

**Branch:** `feat/p1-08-g1` off up-to-date `main` (do not start until Task 1.7
is merged).

- [ ] No product code changes. Run the G1 checklist and record commands,
      outputs, and screenshots in the PR body.
- [ ] Verify pgTAP: 0 cross-tenant access and client writes denied
      (`bunx supabase test db`).
- [ ] Verify Clerk signed-out redirect and signed-in `/app` access.
- [ ] Verify create and revoke flows through the UI/service, including state
      and audit rows.
- [ ] Verify revoked machines block further transitions.
- [ ] Run all gates: `bun run lint`, `bun run typecheck`, `bun test`,
      `bun run build`, `bunx supabase test db`.
- [ ] Fresh read-only bug-hunt subagent on the diff (no product code, so
      scope is the verification evidence); note unavailable-model fallbacks.
- [ ] Open a non-draft PR with problem, fix (verification notes), and
      `Verification:` evidence; update this file to Task 2.1; tick Task 1.8
      in `plan.md` before merge.
- [ ] Babysit only checks/comments newer than the last push; verify/fix real
      findings; dismiss false positives in writing.
- [ ] Merge when required checks are green and findings are resolved.

**Out of scope:** new features or refactors.

**Done when:** G1 is met with recorded evidence, all gates pass, the PR is
merged, Task 1.8 is ticked in `plan.md`, and this file points to Task 2.1.

## Next

1. Task 2.1 — OIDC replay table.
2. Full Phase 2 plan: `plan.md`.
