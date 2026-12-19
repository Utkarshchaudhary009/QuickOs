# TODO/execute.md — current task

> One task at a time. Finish, verify, and merge the current task's PR before
> starting the next. Plan (phases/tasks/gates/stack): `plan.md`.

## Current: Task 1.6 — Machine lifecycle + audit (Phase 1)

**Goal:** Enforce the machine state machine in a locking database function
with audit rows, and expose owner-authorized create/transition services.

**Branch:** `feat/p1-06-lifecycle` off up-to-date `main` (do not start until
Task 1.5 is merged).

- [ ] Add domain module `src/lib/machines/lifecycle.ts` with states `pending,
      starting, running, stopping, stopped, failed, revoked` and allowed
      transitions:
      - `pending → starting`
      - `starting → running | failed`
      - `running → stopping | failed`
      - `stopping → stopped | failed`
      - any non-revoked → `revoked` (kill switch)
      - `revoked` → none (terminal)
- [ ] Add server service `src/lib/machines/service.ts` that enforces owner
      authz before using the service role.
- [ ] Add a DB migration with a `security definer` function (fixed
      `search_path`) that locks the machine row, validates the transition,
      rejects revoked/unknown transitions, updates `state`/`revoked_at`, and
      inserts `audit_logs` (`actor` = Clerk `sub` for user actions;
      `machine:<id>` or `system:<name>` for server actions; `target` = machine
      UUID text for machine lifecycle audits). Grant execute to `service_role`
      only.
- [ ] Creating a machine inserts `pending` plus an audit row.
- [ ] Add table-driven unit tests for every allowed/denied transition.
- [ ] Add a local DB integration test proving state + audit row, invalid
      transition rejected, revoke from each non-revoked state, and no
      transition after revoke.
- [ ] Verify with local Supabase and `psql`; screenshot only if UI changes.
- [ ] Run all four Bun gates and open a non-draft PR: problem, fix,
      `Verification:` note with tests and gates.
- [ ] Fresh read-only bug-hunt subagent on the diff; fix reproduced findings,
      dismiss the rest in writing.
- [ ] Babysit only checks/comments newer than the last push; verify/fix real
      findings; dismiss false positives in writing.
- [ ] Tick Task 1.6 in `plan.md` and replace this file with Task 1.7
      (Minimal protected machine UI) from `plan.md`.
- [ ] Merge when required checks are green and findings are resolved.

**Out of scope:** UI, API routes, real start/stop, timers, runner,
retry/restart transitions from `failed`/`stopped` (add with the runner flow).

**Done when:** unit and local DB integration tests pass for every allowed/
denied transition and revoke behavior, audit rows are written with the
correct actor/target, all four gates pass, review is clean, Task 1.6 is ticked
in `plan.md`, the PR is merged, and this file points to Task 1.7.

## Next

1. Task 1.7 — Minimal protected machine UI.
2. Task 1.8 — G1 verification.
3. Full Phase 1/2 plan: `plan.md`.
