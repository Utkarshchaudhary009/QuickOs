# AGENTS.md

QuickOS is a production product repository. Keep changes small, typed, tested,
and verified before handoff.

## Workflow

- Read `TODO/execute.md` first and work only on the current milestone.
- Use a feature branch and open a PR; do not push directly to `main`.
- Before finishing, run: `npm run lint`, `npm run typecheck`, `npm test`,
  `npm run build` (or document why a gate is unavailable).
- Never commit secrets, tokens, `.env` files, or real credentials.

## Engineering rules

- Prefer deterministic controls over prose: strict TypeScript, lint rules,
  architecture boundaries, tests, and CI.
- When an agent failure recurs, fix it with a lint rule, type, test, or simpler
  API instead of adding more instructions.
- Comments only explain non-obvious constraints; do not narrate code.
- Keep dependencies minimal; do not add a library without checking existing
  project conventions and bundle/maintenance cost.
- UI work must include loading, empty, error, and mobile states.
