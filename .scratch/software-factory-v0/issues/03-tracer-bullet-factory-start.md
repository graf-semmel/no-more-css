# 03: Tracer bullet — factory start runs one ready ticket to a green PR

Status: ready
Blocked by: 01 (Spike — Verify agy headless run assumptions), 02 (Set up repository feedback loops)
Spec: `.scratch/software-factory-v0/spec.md`

## What to build

Build the minimal end-to-end **orchestrator** under `factory/` in zero-dependency TypeScript (executed directly by Node `>=22` with no build step) that performs one implement **task**: on `factory start`, fetch `origin/main` from the **git host** (GitHub), read durable **ticket state** from `.scratch/*/issues/<NN>-<slug>.md` on `origin/main`, pick the first ready **ticket**, run headless sandboxed `agy` in a fresh isolated worktree on this **runner** with **no GitHub token**, run `npm run check` as a hard **brake**, set `Status: done` on the target ticket, push `factory/<spec>/<NN>-<slug>`, and open a PR referencing the ticket.

## Code & files touched

- `.gitignore` — add `factory/.*/` so `factory/.state/`, `factory/.logs/`, and `factory/.worktrees/` are never committed.
- `factory/config.json` — configurable model IDs (from Ticket 01), `timeLimitMinutes: 30`, `branchPrefix: "factory/"`, `checkCommand: "npm run check"`, and sandbox/allowlist settings (from Ticket 01).
- `factory/cli.ts` — CLI entry point supporting `factory start`.
- `factory/tickets.ts` — pure parser & selector for `.scratch/*/issues/<NN>-<slug>.md` (accepting both `Status:` and `**Status:**`, parsing `Blocked by:`, deriving ticket identity `<spec>/<NN>-<slug>` and deterministic branch `factory/<spec>/<NN>-<slug>`).
- `factory/git.ts`, `factory/github.ts`, `factory/runner.ts` — fetch `origin/main`, read ticket files from `origin/main` via git, acquire single-instance PID lockfile in `factory/.state/lock.json`, create fresh worktree under `factory/.worktrees/`, invoke sandboxed headless `agy` with `GITHUB_TOKEN`/`GH_TOKEN` and secrets stripped, run `npm run check` as a hard brake, verify only intended files changed (no other ticket files touched), set `Status: done` in the target ticket file, commit, push, and create a PR referencing the ticket using the factory's repo-scoped GitHub token.
- `factory/tickets.test.ts` — unit tests using `node --test` covering ticket parsing, status normalization, identity/branch derivation, and single-ticket selection without touching git, GitHub, or `agy`.
- `.scratch/software-factory-v0/issues/03-tracer-bullet-factory-start.md` — mark `Status: done` in the PR.

## Acceptance criteria

- [ ] `factory/.*/` is gitignored and no transient state, logs, or worktrees appear in `git status`.
- [ ] `factory/` runs directly under `node factory/cli.ts` with zero build step and zero runtime dependencies; models, time limit, branch prefix, and check command are read from `factory/config.json`.
- [ ] `factory start` acquires a single-instance PID lockfile under `factory/.state/` (rejecting concurrent `factory start` runs and cleaning stale dead-PID locks safely).
- [ ] Reads durable ticket state exclusively from fetched `origin/main` (never from the local working tree or current branch).
- [ ] Creates a fresh git worktree under `factory/.worktrees/` on branch `factory/<spec>/<NN>-<slug>` and runs headless sandboxed `agy` with **no GitHub token** (`GITHUB_TOKEN` and `GH_TOKEN` unset) and no other secrets in its environment.
- [ ] After a clean agent exit, the orchestrator runs `npm run check` as a hard brake; only if `check` passes does it verify no other ticket files were modified, set `Status: done` in the target ticket file, commit, push `factory/<spec>/<NN>-<slug>`, and open one PR referencing the ticket using the factory's repo-scoped GitHub token.
- [ ] Unit tests in `factory/tickets.test.ts` pass via `npm run check` without touching git, GitHub, or `agy`.
- [ ] This ticket file is updated to `Status: done` in its own PR.
