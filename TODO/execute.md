# TODO/execute.md — current task

> One task at a time. Finish, verify, and merge the current task's PR before
> starting the next. Plan (phases/tasks/gates/stack): `plan.md`.

## Current: Task 2.6 — G2 verification + live proof (Phase 2)

**Goal:** Prove the full bootstrap path end to end: run the automated G2 matrix
and verify a live GitHub `workflow_dispatch` token against a bound scratch
machine with a real 200 and replay 401.

**Branch:** `feat/p2-06-g2` off up-to-date `main` (do not start until Task 2.5
is merged).

- [ ] Run the full G2 matrix from Task 2.5 and record the concurrent result
      plus the full pass/fail table.
- [ ] Bind a machine to a scratch repo/workflow you control via SQL/service
      role (no binding UI yet).
- [ ] Run a `workflow_dispatch` job that requests
      `audience: quickos-bootstrap` and POST the token to a preview deployment
      or local tunnel; capture 200; replay the same token for 401; verify wrong
      repo/workflow yields 401.
- [ ] If preview or live credentials are unavailable, stop and ask; do not
      mark G2 green.
- [ ] Record evidence in the PR body and update this file to Phase 3 planning.
- [ ] Verify all four gates: `bun run lint`, `bun run typecheck`, `bun test`,
      `bun run build`.
- [ ] Spawn a fresh read-only bug-hunt subagent on the diff; fix reproduced
      findings, dismiss false positives in writing, and note unavailable-model
      fallbacks.
- [ ] Open a non-draft PR with problem, fix, and `Verification:` evidence;
      tick Task 2.6 in `plan.md` before merge.
- [ ] Babysit only checks/comments newer than the last push; verify/fix real
      findings; dismiss false positives in writing.
- [ ] Merge when required checks are green and findings are resolved.

**Out of scope:** Phase 3 repo connect, workflow template, env broker; live
credentials are not to be invented.

**Done when:** the matrix is green, live 200 for the bound repo/workflow and
replay/wrong repo/wrong workflow 401 evidence is recorded, all gates are
green, the PR is merged, Task 2.6 is ticked in `plan.md`, and this file points
to Phase 3 planning.

## Next

1. Phase 3 planning (`plan.md`).
