# AGENTS.md

QuickOS turns a hosted Linux runtime into a ready-to-use dev machine.
Work only on the current task in `TODO/execute.md`; planned work is
`TODO/plan.md`; unplanned ideas are `TODO/ideas.md`.

## Toolchain

Use Bun for installs, scripts, and Next.js. Use `bun test` for unit tests.
Never use npm, yarn, or pnpm.

## Before push

1. Verify the change directly: run it, show output, screenshot, or trace.
2. Spawn a fresh read-only subagent to hunt bugs in the diff. Use a different
   model when available. Fix only reproduced findings; dismiss the rest with a
   reason. For UI tasks, that subagent must also run/screenshot the UI and
   review it against the UI/UX principles below.
3. Write or update unit tests for every behavior change.
4. Run the gates: `bun run lint`, `bun run typecheck`, `bun test`,
   `bun run build`. If a gate does not exist yet, say so.

Never push red or unverified work.

## UI/UX

- Design first: define layout, hierarchy, the one primary action, and the
  loading, empty, error, and mobile states before coding.
- Reduce cognitive load: plain labels, chunked content, recognition over
  recall, no unnecessary elements or choices.
- Great defaults: the common case works out of the box; defaults are safe,
  reversible, and easy to change.
- Reduce friction: fewer steps and fields, reuse prior input, immediate
  feedback, undo over confirmation.
- Apply the laws: Jakob's (familiar patterns), Hick's (fewer choices),
  Fitts's (large targets), Miller's (chunking), Tesler's (keep complexity in
  the system), proximity/common region (group related items),
  Aesthetic-Usability (clean, legible, high contrast).
- Accessibility and mobile: keyboard/focus, labels, contrast, reduced motion,
  and touch targets.
- A UI subagent review is required before push; fix reproduced findings and
  re-review. Dismiss false positives in writing.
- Load the `ui-ux-laws` skill before UI design or review; cite its law IDs in
  findings.

## PR

- Feature branch. Never push `main`.
- One task = one PR off up-to-date `main`; merge it before starting the next
  task. No stacked or long-lived PRs.
- Tick the task checkbox in `TODO/plan.md` in the task PR before merge.
- Smallest change; no scope creep.
- Non-draft PR: problem, fix, then a `Verification:` note.
- No secrets, tokens, or real `.env` files (a names-only `.env.example` is
  fine).

## Babysit and merge

- Spawn a subagent to babysit the PR. Act only on checks/comments newer than
  the last push; verify every bot finding against the code; fix real issues;
  resolve false positives with a written reason.
- Rebase when behind. Keep the PR small.
- Merge when required checks are green and findings are resolved. Ask if the
  gate cannot pass.

## Rules

- Find the simplest solution: take the shortest path that works, not the
  cleverest one.
- A repeated agent mistake becomes a lint rule, type, or test. Prose last.
- The author never approves its own work; review is read-only.
- No comments, except one that links an upstream issue/RFC URL. Enforce this
  with a lint rule once the scaffold exists.
- Minimal dependencies. UI needs loading, empty, error, and mobile states.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
