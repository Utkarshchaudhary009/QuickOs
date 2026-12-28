# TODO/execute.md — current task

> One task at a time. Finish, verify, and merge the current task's PR before
> starting the next. Plan (phases/tasks/gates/stack): `plan.md`.

## Current: Task 3.1 — GitHub App and install-state schema

Phase 2 is complete and G2 is verified. Phases 3, 4, and 5 are planned in
`plan.md`; the next executable task is 3.1.

**Goal:** Land the Phase 3 schema and constraints with pgTAP proof, then hand
off to Task 3.2.

- [ ] Read Phase 3 + Task 3.1 in `TODO/plan.md`; create
      `feat/p3-01-github-app-schema` off up-to-date `main`.
- [ ] Add the migration for `github_installations`,
      `github_installation_grants`, `github_install_states`, the all-or-none
      machine binding check, the partial unique index, RLS, and grants.
- [ ] Add pgTAP coverage for all-or-none bindings, active duplicate rejection,
      revoked reuse, state expiry/format, and denied client access.
- [ ] Verify with `bunx supabase db reset`, psql `\d+`, `bunx supabase test db`,
      and all four Bun gates.
- [ ] Run the `AGENTS.md` loop; open a non-draft PR; tick 3.1 in `plan.md` and
      update this file to Task 3.2 in that PR before merge.

## Next

1. Merge 3.1, then start 3.2 GitHub App API client.
