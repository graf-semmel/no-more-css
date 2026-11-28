# 05: Hard brakes — failure blocking, timeouts, quota retries, and factory unblock

Status: ready
Blocked by: 04 (Serial queue, blocker gating, and factory status with live observability)
Spec: `.scratch/software-factory-v0/spec.md`

## What to build

Implement all failure **brakes** and recovery mechanics in `factory/`: per-**run** timeouts, distinguishing `waiting for quota` from `blocked`, cleaning up isolated worktrees on failure/timeout/quota so retries always start fresh from `origin/main`, detecting closed-unmerged PRs on the **git host** as `blocked`, and adding `factory unblock <ticket>` so cleared tickets return to `ready` without immediately re-blocking on old closed PRs.

## Code & files touched

- `factory/state.ts` — read/write local transient state under `factory/.state/` keyed by ticket identity (`<spec>/<NN>-<slug>`): `blocked` notes (reason + log path), `waiting for quota` notes, and ignored closed PR numbers per ticket.
- `factory/state.test.ts` — unit tests via `node --test` for allowed **ticket state** transitions, quota retry clearing, closed-unmerged PR detection, and ignored closed PR filtering after `factory unblock`, without touching git, GitHub, or `agy`.
- `factory/runner.ts` — enforce `timeLimitMinutes` from `factory/config.json` (graceful SIGTERM followed by grace period and SIGKILL), classify quota exhaustion vs. hard failure using Ticket 01 signatures, always remove the isolated worktree under `factory/.worktrees/` on failure/timeout/quota, and never push or open a PR when `npm run check` fails or the agent exits non-zero.
- `factory/cli.ts`, `factory/queue.ts`, `factory/github.ts` — treat unignored closed-unmerged PRs for a ticket's deterministic branch as `blocked` on `factory status` and `factory start`; implement `factory unblock <ticket>` clearing the local `blocked` note and recording closed PR number(s) as ignored; recreate branch cleanly from `origin/main` on retry.
- `.scratch/software-factory-v0/issues/05-brakes-timeouts-quota-unblock.md` — mark `Status: done` in the PR.

## Acceptance criteria

- [ ] A run exceeding `timeLimitMinutes` terminates cleanly (SIGTERM then SIGKILL), removes its worktree, records a `blocked` note with timeout reason and log path in `factory/.state/`, opens no PR, and stops the factory.
- [ ] A run failing `npm run check` or exiting non-zero (non-quota) removes its worktree, opens no PR, records a `blocked` note with reason and log path in `factory/.state/`, and stops the factory.
- [ ] A run hitting quota exhaustion (per Ticket 01 detection rules) removes its worktree, records `waiting for quota` in `factory/.state/`, and stops the factory; the next `factory start` automatically retries the ticket fresh from `origin/main`.
- [ ] A ticket whose PR was closed unmerged displays as `blocked` on `factory status` and is skipped by `factory start`.
- [ ] `factory unblock <ticket>` clears the `blocked` note and records the closed PR number(s) as ignored in `factory/.state/` so the ticket returns to `ready` without immediately re-blocking; on retry, its branch is recreated cleanly from `origin/main` and pushed to a fresh PR.
- [ ] Unit tests in `factory/state.test.ts` pass via `npm run check` without touching git, GitHub, or `agy`.
- [ ] This ticket file is updated to `Status: done` in its own PR.
