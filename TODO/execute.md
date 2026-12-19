# TODO/execute.md — current task

> One task at a time. Finish, verify, and merge the current task's PR before
> starting the next. Plan (phases/tasks/gates/stack): `plan.md`.

## Current: Task 1.1 — Scaffold (Phase 1: Control Plane Foundation)

**Goal:** a green Next.js 16.5.3 / React 19.3.1 app with strict TypeScript,
Tailwind 4.3.5, Biome 2.6.11, Bun scripts, and a `bun test` smoke test.

**Branch:** `feat/p1-01-scaffold` off up-to-date `main`.

- [ ] Add `package.json` with pinned versions and scripts: `dev`, `build`,
      `start`, `lint`, `typecheck`, `test`.
- [ ] Add the Next.js app (`src/app`), strict `tsconfig.json`, Tailwind 4.3.5
      (`@tailwindcss/postcss` + `@import "tailwindcss";`), and `biome.json`.
- [ ] Add one small pure module used by the page and its `bun test` smoke test.
- [ ] `bun install`; `bun run lint`, `bun run typecheck`, `bun test`,
      `bun run build` pass.
- [ ] Run `bun run dev`, open `/`, confirm 200 and the scaffold heading.
- [ ] Spawn a fresh read-only bug-hunt subagent on the diff; fix reproduced
      findings, dismiss the rest in writing.
- [ ] Open a non-draft PR: problem, fix, `Verification:` note with gate output
      and the dev smoke.
- [ ] Babysit only checks/comments newer than the last push; verify/fix real
      findings; dismiss false positives in writing.
- [ ] Tick Task 1.1 in `plan.md` and replace this file with Task 1.2 (CI)
      from `plan.md`.
- [ ] Merge when required checks are green and findings are resolved.

**Out of scope:** CI, Clerk, Supabase, database, real UI, deploy.

**Done when:** all four gates pass from a clean checkout, the dev smoke passes,
Task 1.1 is ticked in `plan.md`, the PR is merged, and this file points to
Task 1.2.

## Next

1. Task 1.2 — CI on PRs (`.github/workflows/ci.yml`).
2. Task 1.3 — Supabase schema v1.
3. Full Phase 1/2 plan: `plan.md`.
