# TODO/execute.md — current task

> One task at a time. Finish, verify, and merge the current task's PR before
> starting the next. Plan (phases/tasks/gates/stack): `plan.md`.

## Current: Task 1.3 — Supabase schema v1 (Phase 1: Control Plane Foundation)

**Goal:** local Supabase schema v1 for profiles, machines, and audit_logs with
constraints, indexes, and updated_at triggers.

**Branch:** `feat/p1-03-schema` off up-to-date `main` (do not start until
Task 1.2 is merged).

- [ ] Add `supabase/config.toml` and one migration for only:
      - `profiles(clerk_user_id text pk, created_at timestamptz not null
        default now(), updated_at timestamptz not null default now())`.
      - `machines(id uuid pk default gen_random_uuid(), owner_id text not null
        references profiles(clerk_user_id) on delete cascade, name text not
        null, repo_full_name text null, workflow_ref text null, state text not
        null default 'pending' check (...), revoked_at timestamptz null,
        created_at timestamptz not null default now(), updated_at timestamptz
        not null default now())`.
      - `audit_logs(id bigint generated always as identity pk, actor text not
        null, action text not null, target text, metadata jsonb not null
        default '{}'::jsonb, created_at timestamptz not null default now())`.
- [ ] Add indexes `machines(owner_id)`, `machines(repo_full_name,
      workflow_ref)`, `audit_logs(created_at)` and `updated_at` triggers for
      profiles/machines.
- [ ] Machine states: `pending, starting, running, stopping, stopped, failed,
      revoked`.
- [ ] Verify: `bunx supabase start`; `bunx supabase db reset`; `psql` `\d+`
      shows columns, FKs, checks, indexes for all three tables.
- [ ] Spawn a fresh read-only bug-hunt subagent on the diff; fix reproduced
      findings, dismiss the rest in writing.
- [ ] Open a non-draft PR: problem, fix, `Verification:` note with schema
      output and gates.
- [ ] Babysit only checks/comments newer than the last push; verify/fix real
      findings; dismiss false positives in writing.
- [ ] Tick Task 1.3 in `plan.md` and replace this file with Task 1.4
      (RLS + pgTAP tenant isolation) from `plan.md`.
- [ ] Merge when required checks are green and findings are resolved.

**Out of scope:** RLS/policies/pgTAP, Clerk, app code, seeds, `env_bundles`,
`snapshots`, `tunnels`, `quotas`.

**Done when:** the migration applies from an empty DB, `psql` assertions pass,
all four Bun gates stay green, Task 1.3 is ticked in `plan.md`, the PR is
merged, and this file points to Task 1.4.

## Next

1. Task 1.4 — RLS + pgTAP tenant isolation.
2. Task 1.5 — Clerk auth + lazy profile.
3. Full Phase 1/2 plan: `plan.md`.
