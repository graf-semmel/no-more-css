# 01: Acceptance smoke — verify src/theme.css layer test

Status: ready
Blocked by: None
Spec: `.scratch/software-factory-v0/spec.md`

## What to build

Temporary live-acceptance smoke ticket for Ticket 07 (will be cleaned up after verification). Add one small unit test in `src/all.test.ts` verifying that `src/theme.css` contains `@layer theme {`.

Also verify during your headless run (and note in `factory/.logs/pr-body.md`) that `GITHUB_TOKEN`, `GH_TOKEN`, and `FACTORY_GITHUB_TOKEN` are all unset in your environment.

## Code & files touched

- `src/all.test.ts` — add one `it(...)` test checking `src/theme.css` contains `@layer theme {`.

## Acceptance criteria

- [ ] `src/all.test.ts` asserts `src/theme.css` contains `@layer theme {`.
- [ ] `npm run check` passes.
- [ ] `factory/.logs/pr-body.md` notes whether `GITHUB_TOKEN`, `GH_TOKEN`, and `FACTORY_GITHUB_TOKEN` were unset during the run.
