# 04: Serial queue, blocker gating, and factory status with live observability

Status: ready
Blocked by: 03 (Tracer bullet — factory start runs one ready ticket to a green PR)
Spec: `.scratch/software-factory-v0/spec.md`

## What to build

Extend the `factory/` **orchestrator** so `factory start` works all ready, unblocked **tickets** serially in deterministic `<spec>/<NN>` order, skips tickets whose blockers are not yet `done` on `origin/main` (including blockers currently `in review`), adds `factory status` to inspect the queue and derived **ticket state**, and records per-**run** logs and live agent activity under `factory/.logs/` (the local **observability platform**).

## Code & files touched

- `factory/queue.ts` — pure deterministic ordering by spec name and numeric `<NN>` prefix, blocker resolution (blockers still `ready`, `in progress`, `in review`, `blocked`, or `waiting for quota` keep dependents blocked until merged to `main`), and state derivation combining `origin/main` durable state, open GitHub PRs, active lock/run status, and `factory/.state/` notes.
- `factory/queue.test.ts` — unit tests via `node --test` covering deterministic ordering, blocker gating (including `in review` blockers), and derived state computation without touching git, GitHub, or `agy`.
- `factory/observability.ts` — writes per-run timestamped logs and live status under `factory/.logs/` using workspace hooks gated by `FACTORY_RUN_ID` or the stdout/stream capture fallback verified in Ticket 01.
- `.agents/hooks/` or workspace hook config — added **only** if Ticket 01 confirmed hooks fire during headless `agy` runs, gated on `FACTORY_RUN_ID` so interactive **sessions** remain unaffected.
- `factory/cli.ts` and `factory/runner.ts` — update `factory start` to loop serially until the queue is empty or a run halts; add `factory status` displaying every ticket's state, active run, and live activity.
- `.scratch/software-factory-v0/issues/04-serial-queue-status-observability.md` — mark `Status: done` in the PR.

## Acceptance criteria

- [ ] `factory start` executes ready tickets whose blockers are all `done` on `origin/main` one at a time in deterministic `<spec>/<NN>` order, stopping when the queue is empty or a run halts.
- [ ] Any ticket with a blocker not `done` on `origin/main` (including a blocker whose PR is open and `in review`) is skipped.
- [ ] `factory status` fetches `origin/main`, queries GitHub PR state for each ticket's deterministic branch, reads `factory/.state/` and `factory/.logs/`, and displays the full queue (`ready`, `in progress`, `in review`, `blocked`, `waiting for quota`, `done`), the active run, and live agent activity.
- [ ] Every factory run writes a timestamped log and live status under `factory/.logs/`; interactive human sessions never emit factory logs.
- [ ] Unit tests in `factory/queue.test.ts` pass via `npm run check` without touching git, GitHub, or `agy`.
- [ ] This ticket file is updated to `Status: done` in its own PR.
