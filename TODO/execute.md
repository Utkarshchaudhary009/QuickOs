# TODO/execute.md — current task

> One task at a time. Finish, verify, and merge the current task's PR before
> starting the next. Plan (phases/tasks/gates/stack): `plan.md`.

## Current: Task 1.4 — RLS + pgTAP tenant isolation (Phase 1)

**Goal:** RLS policies isolate tenants by JWT `sub` (proven in pgTAP with
synthetic `request.jwt.claims`), deny client writes, and keep owned-machine
lifecycle audits visible to the owner.

**Branch:** `feat/p1-04-rls` off up-to-date `main` (do not start until Task 1.3
is merged).

- [ ] Enable RLS on all three tables.
- [ ] Policies:
      - `profiles` select: `clerk_user_id = auth.jwt()->>'sub'`.
      - `machines` select: `owner_id = auth.jwt()->>'sub'`.
      - `audit_logs` select: `actor = auth.jwt()->>'sub'` OR the row targets a
        machine owned by that `sub` (`target` = machine UUID text).
      - No insert/update/delete policies for `anon` or `authenticated`; grant
        `select` and revoke `insert/update/delete` from those roles. Service
        role keeps writes and bypasses RLS; server uses it only after authz.
- [ ] Add `supabase/tests/tenant_isolation.test.sql`: 2 profiles, 2 machines,
      3 audit rows (own actor, other actor, owned-machine lifecycle actor);
      assert each user sees only their own plus owned-machine audit rows (0
      cross-tenant), client insert/update/delete fails, service role can write.
      Enable the `pgtap` extension in the test setup and prove policies with
      synthetic `request.jwt.claims`; real Clerk session-token forwarding is out
      of scope until Clerk is wired.
- [ ] Verify: `bunx supabase test db` green; show TAP output and `\dp`
      policies.
- [ ] Spawn a fresh read-only bug-hunt subagent on the diff; fix reproduced
      findings, dismiss the rest in writing.
- [ ] Open a non-draft PR: problem, fix, `Verification:` note with pgTAP
      output, policies, and gates.
- [ ] Babysit only checks/comments newer than the last push; verify/fix real
      findings; dismiss false positives in writing.
- [ ] Tick Task 1.4 in `plan.md` and replace this file with Task 1.5
      (Clerk auth + lazy profile) from `plan.md`.
- [ ] Merge when required checks are green and findings are resolved.

**Out of scope:** Clerk wiring, app code, CI DB job, other tables.

**Done when:** `bunx supabase test db` is green with pgTAP isolation proof,
all four Bun gates stay green, Task 1.4 is ticked in `plan.md`, the PR is
merged, and this file points to Task 1.5.

## Next

1. Task 1.5 — Clerk auth + lazy profile.
2. Task 1.6 — Machine lifecycle + audit.
3. Full Phase 1/2 plan: `plan.md`.
