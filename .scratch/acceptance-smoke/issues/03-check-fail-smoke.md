# 03: Acceptance smoke — deliberate check brake failure

Status: ready
Blocked by: 01 (Acceptance smoke — verify src/theme.css layer test)
Spec: `.scratch/software-factory-v0/spec.md`

## What to build

Temporary live-acceptance smoke ticket for Ticket 07 that intentionally tests the orchestrator's `npm run check` hard brake.

Create `src/deliberate-check-fail.ts` containing exactly:

```ts
export const broken: number = "intentional-check-failure";
```

Leave that intentional TypeScript error in place and exit immediately **without** fixing it, so the orchestrator's post-run `npm run check` brake catches the failure, cleans up the worktree, records a `blocked` note with reason and log path, and opens no PR.

## Code & files touched

- `src/deliberate-check-fail.ts` — intentional type error to prove the orchestrator `npm run check` brake rejects broken runs.

## Acceptance criteria

- [ ] `src/deliberate-check-fail.ts` is created with the intentional type error and left unfixed so `npm run check` exits non-zero.
