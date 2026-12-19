# TODO/execute.md — current task

> One task at a time. Finish, verify, and merge the current task's PR before
> starting the next. Plan (phases/tasks/gates/stack): `plan.md`.

## Current: Task 1.2 — CI on PRs (Phase 1: Control Plane Foundation)

**Goal:** GitHub Actions CI on `pull_request` and `push` to `main` runs the
four gates with Node 24 + Bun and cancels superseded runs.

**Branch:** `feat/p1-02-ci` off up-to-date `main` (do not start until Task 1.1
is merged).

- [ ] Add `.github/workflows/ci.yml` on `pull_request` and `push` to `main`.
- [ ] Set up Node 24 + pinned Bun, run `bun install --frozen-lockfile`,
      `bun run lint`, `bun run typecheck`, `bun test`, `bun run build`.
- [ ] Cancel superseded runs; no secrets.
- [ ] Verify the workflow runs on this PR; all jobs green; link the run.
- [ ] Spawn a fresh read-only bug-hunt subagent on the diff; fix reproduced
      findings, dismiss the rest in writing.
- [ ] Open a non-draft PR: problem, fix, `Verification:` note with gate output
      and workflow run link.
- [ ] Babysit only checks/comments newer than the last push; verify/fix real
      findings; dismiss false positives in writing.
- [ ] Tick Task 1.2 in `plan.md` and replace this file with Task 1.3
      (Supabase schema v1) from `plan.md`.
- [ ] Merge when required checks are green and findings are resolved.

**Out of scope:** deploy, Supabase/pgTAP jobs, previews, branch protection
(repo setting; enable after the workflow is green if permissions allow).

**Done when:** the workflow runs green on this PR, Task 1.2 is ticked in
`plan.md`, the PR is merged, and this file points to Task 1.3.

## Next

1. Task 1.3 — Supabase schema v1.
2. Task 1.4 — RLS + pgTAP tenant isolation.
3. Full Phase 1/2 plan: `plan.md`.
