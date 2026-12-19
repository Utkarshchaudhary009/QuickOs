# TODO/execute.md — current task

> One task at a time. Finish, verify, and merge the current task's PR before
> starting the next. Plan (phases/tasks/gates/stack): `plan.md`.

## Current: Task 1.7 — Minimal protected machine UI (Phase 1)

**Goal:** Ship the protected machine list, create form, and revoke kill switch
backed by the Task 1.6 lifecycle service.

**Branch:** `feat/p1-07-machine-ui` off up-to-date `main` (do not start until
Task 1.6 is merged).

- [ ] Add a protected `/app` machine list showing name, state, revoked flag,
      and timestamps for the signed-in owner.
- [ ] Add a create form (name only) using a server action that calls
      `requireUser()` before `createMachine()`.
- [ ] Add a revoke kill switch per machine that calls `requireUser()` then
      `transitionMachine()` to `revoked`.
- [ ] Provide loading, empty, error, and mobile states; keyboard/focus,
      labels, contrast, and touch targets.
- [ ] Add server-action authz tests (non-owner denied) and create/revoke
      behavior/state-rendering tests.
- [ ] Verify by running the app: screenshot loading, empty, error, populated,
      and mobile states; create and revoke a machine; confirm state and audit
      row. Fresh UI subagent runs/screenshots and reviews against
      `ui-ux-laws`; fix reproduced findings, dismiss false positives in
      writing.
- [ ] Fresh read-only bug-hunt subagent on the diff; fix reproduced findings,
      dismiss the rest in writing.
- [ ] Run all four Bun gates and open a non-draft PR: problem, fix,
      `Verification:` note with screenshots, tests, and gates.
- [ ] Babysit only checks/comments newer than the last push; verify/fix real
      findings; dismiss false positives in writing.
- [ ] Tick Task 1.7 in `plan.md` and replace this file with Task 1.8 (G1
      verification) from `plan.md`.
- [ ] Merge when required checks are green and findings are resolved.

**Out of scope:** repo/workflow binding, env bundles, snapshots, tunnels,
quotas, real start/stop, dashboard styling.

**Done when:** the UI is verified with screenshots and live create/revoke,
audit rows are correct, tests and all four gates pass, UI and bug-hunt reviews
are clean, Task 1.7 is ticked in `plan.md`, the PR is merged, and this file
points to Task 1.8.

## Next

1. Task 1.8 — G1 verification.
2. Phase 2: Task 2.1 — OIDC replay table.
3. Full Phase 1/2 plan: `plan.md`.
