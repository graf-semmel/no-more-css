# 02: Set up repository feedback loops (check, CI, agents.md)

Status: ready
Blocked by: None (can start immediately)
Spec: `.scratch/software-factory-v0/spec.md`

## What to build

Run the installed `.agents/skills/setup-feedback-loops/SKILL.md` skill on `no-more-css` so coding agents and the factory **orchestrator** get one fast, trustworthy red/green `npm run check` **brake**, matching PR CI on GitHub (the **git host**), and explicit agent rules in `agents.md`. Keep the existing lowercase `agents.md` filename casing rather than creating a second `AGENTS.md`.

Context from the spec:
- Every later factory **run** depends on `npm run check` as its hard automated brake before a PR can be opened or review fixes pushed.
- Scope is the minimum viable set (typecheck/compile, lint + format check, unit tests including future `factory/**/*.test.ts` files, and `.github/workflows/check.yml` on `pull_request` and pushes to `main`).

## Code & files touched

- `package.json` — add the aggregate `check` script (`npm run check`) covering typecheck/compile, lint/format check, and unit tests (e.g., Node's native `node --test`).
- `.github/workflows/check.yml` — triggered on `pull_request` and pushes to `main`, with pinned action versions, zero secrets, running `npm run check`.
- `agents.md` — add a `## Feedback loops` section under ~15 lines (preserving lowercase `agents.md`).
- Any minimal config needed for the agreed typecheck/lint/test loops during `setup-feedback-loops`.
- `.scratch/software-factory-v0/issues/02-setup-feedback-loops.md` — mark `Status: done` in the PR.

## Acceptance criteria

- [ ] Followed `.agents/skills/setup-feedback-loops/SKILL.md` steps 1–6 (Detect, Audit, Decide, Implement, Prove each loop can fail, Hand off).
- [ ] `npm run check` runs typecheck/compile, lint/format check, and unit tests (supporting `factory/**/*.test.ts` when added), exits non-zero on any failure, and completes well under 3 minutes locally.
- [ ] `.github/workflows/check.yml` runs the exact same `npm run check` command on `pull_request` and pushes to `main`, with pinned action versions and no secrets.
- [ ] `agents.md` (lowercase, not a new `AGENTS.md`) contains `## Feedback loops` documenting `npm run check` and both rules (run `check` before every commit/PR/fix/reply; never delete, skip, or weaken a test or check).
- [ ] Each check loop was proven to fail with a readable message on a local scratch branch (discarded without pushing), and the before/after audit table plus failure-proof results are recorded in the PR body.
- [ ] **Step 9 hand-off reminder included in the PR body and final session reply**: remind the developer after merge to (1) create the factory's repo-only GitHub fine-grained PAT (`Contents` and `Pull requests` only) and (2) enable branch protection / ruleset on `main` requiring a PR and passing `check` status **with administrator bypass disabled**.
- [ ] This ticket file is updated to `Status: done` in its own PR.
