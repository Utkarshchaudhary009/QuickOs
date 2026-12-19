# TODO/execute.md — current task

> One task at a time. Finish, verify, and merge the current task's PR before
> starting the next. Plan (phases/tasks/gates/stack): `plan.md`.

## Current: Task 1.5 — Clerk auth + lazy profile (Phase 1)

**Goal:** Authenticated users reach a protected `/app` page; signed-out users
are redirected to sign-in; the first protected request lazily upserts exactly
one `profiles` row for the Clerk user.

**Branch:** `feat/p1-05-clerk` off up-to-date `main` (do not start until Task
1.4 is merged).

- [ ] Install `@clerk/nextjs@7.15.3`, `@supabase/supabase-js@2.120.1`, and
      `@supabase/ssr@0.12.7` (exact pins).
- [ ] Add `ClerkProvider` and `clerkMiddleware` with protected `/app(.*)`.
- [ ] Add server `requireUser()` and lazy `ensureProfile()` upsert on first
      protected request using a server-only service-role Supabase client.
      Read server env lazily so builds need no real secrets.
- [ ] Add a names-only `.env.example` for Clerk + Supabase and document it.
- [ ] Add non-secret dummy values to CI only if the build requires them.
- [ ] Add unit test for `ensureProfile()` idempotency with a mocked Supabase
      client.
- [ ] Verify: signed-out `/app` redirects to sign-in; signed-in `/app` shows
      the user id; `profiles` row exists and is not duplicated on reload.
      Screenshot both states.
- [ ] UI subagent runs/screenshots both states and reviews against
      `ui-ux-laws` (cite law IDs), even for the placeholder.
- [ ] Fresh read-only bug-hunt subagent on the diff; fix reproduced findings,
      dismiss the rest in writing.
- [ ] Run all four Bun gates and open a non-draft PR: problem, fix,
      `Verification:` note with screenshots, unit test, and gates.
- [ ] Babysit only checks/comments newer than the last push; verify/fix real
      findings; dismiss false positives in writing.
- [ ] Tick Task 1.5 in `plan.md` and replace this file with Task 1.6
      (Machine lifecycle + audit) from `plan.md`.
- [ ] Merge when required checks are green and findings are resolved.

**Out of scope:** Clerk webhooks/deletion (revisit in hardening), machine
UI/CRUD, dashboard.

**Done when:** signed-out `/app` redirects to sign-in, signed-in `/app` shows
the user id, `profiles` row exists without duplication on reload, both states
are screenshotted, UI review is clean, unit test and all four gates pass,
Task 1.5 is ticked in `plan.md`, the PR is merged, and this file points to
Task 1.6.

## Next

1. Task 1.6 — Machine lifecycle + audit.
2. Task 1.7 — Minimal protected machine UI.
3. Full Phase 1/2 plan: `plan.md`.
