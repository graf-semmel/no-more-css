---
name: setup-feedback-loops
description: Audit and set up a repo's feedback loops (typecheck, lint, unit tests, CI on pull requests) so coding agents get a fast, trustworthy red/green signal. Run once per repo when adding it to the software factory, before the first /implement or AFK run, or when PRs keep failing review for things a check should have caught.
disable-model-invocation: true
---

# Setup feedback loops

Agents are only as good as the checks they can run. This skill gives the repo one command that answers "red or green?", makes CI run that same command on every PR, and tells every agent (via AGENTS.md) to use it.

Scope is the minimum viable set. Do not add e2e suites, coverage thresholds, mutation testing, or new frameworks unless the user asks. Those are later improvements, surfaced by /retro.

## 1. Detect

Identify languages, package manager and existing tooling from manifests (package.json, pyproject.toml, go.mod, Cargo.toml, etc.), tool config files, and existing workflows in `.github/workflows/`. Read AGENTS.md / CLAUDE.md if present.

## 2. Audit

For each loop, find the existing command, run it, and record the result and wall-clock time:

| Loop                 | Why it matters                                              |
| -------------------- | ----------------------------------------------------------- |
| Typecheck / compile  | Catches whole classes of errors before tests run            |
| Lint + format check  | Enforces conventions mechanically so review doesn't have to |
| Unit tests           | Gives /tdd its red-green signal                             |
| CI on `pull_request` | Gives the human red/green before reviewing                  |

Show the audit as a table (loop, command, status: passing / failing / missing, duration). Stop and show it before changing anything.

## 3. Decide

For each gap, recommend the stack's conventional default and ask the user one question at a time. Prefer a tool already partly in use over introducing a new one.

If an existing check fails, ask whether to fix the causes now or file them as a ticket. Never disable, skip, or loosen a check to get green.

## 4. Implement

- **One aggregate command named `check`** (`npm run check`, `make check`, `just check`, ...). It runs typecheck, lint and unit tests, and exits non-zero on any failure. Aim for under ~3 minutes locally; if slower, tell the user which step dominates.
- **`.github/workflows/check.yml`**, triggered on `pull_request` and on pushes to the default branch, running exactly the same `check` command. Pin action versions. Use no secrets.
- **A `## Feedback loops` section in AGENTS.md**, under ~15 lines, containing:
  - the `check` command and what it runs
  - Rule: run `check` before every commit. Do not open a PR, push a fix, or reply on a review thread while `check` is red.
  - Rule: never delete, skip, or weaken a test or check to make it pass. If a check looks wrong, stop and explain why.

## 5. Prove each loop can fail

A check that never goes red is worthless. On a local scratch branch, introduce one deliberate failure per loop (a type error, a lint violation, a failing assertion), confirm `check` goes red with a readable message, then discard the branch. Never push it.

## 6. Hand off

Commit on `chore/feedback-loops` and open a PR. The body includes the before/after audit table and the results of step 5. If a `pr` skill is installed, follow its body shape.

Do not merge. Tell the user to enable branch protection requiring the `check` job; that's a repo settings change they make themselves.

## Done when

- `check` exists, passes on the default branch, and has been shown to fail for each loop
- CI runs `check` on every PR
- AGENTS.md documents the command and both rules
- The PR is open for the user to review
