# 02: Acceptance smoke — verify src/base.css layer test (blocked by 01)

Status: ready
Blocked by: 01 (Acceptance smoke — verify src/theme.css layer test)
Spec: `.scratch/software-factory-v0/spec.md`

## What to build

Temporary live-acceptance smoke ticket for Ticket 07 (tests blocker gating while `01` is `in review`, closed-unmerged PR blocking + `factory unblock`, and timeout cleanup; will be cleaned up after verification). Add one small unit test in `src/all.test.ts` verifying that `src/base.css` contains `@layer base {`.

## Code & files touched

- `src/all.test.ts` — add one `it(...)` test checking `src/base.css` contains `@layer base {`.

## Acceptance criteria

- [ ] `src/all.test.ts` asserts `src/base.css` contains `@layer base {`.
- [ ] `npm run check` passes.
