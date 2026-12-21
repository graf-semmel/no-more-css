# 01: Control-plane protected paths, secret scan brake, and git env auth

Status: ready
Blocked by: None
Spec: `.scratch/factory-security-hardening/spec.md`
Allow protected paths: factory/

## What to build

Harden the **orchestrator** with deterministic pre-check and pre-push **brakes** and stop leaking GitHub credentials into `git` CLI arguments:

1. **Ticket-scoped `Allow protected paths:` header & control-plane guard (`OWASP AST10`)**:
   - Extend `factory/tickets.ts` to parse an optional `Allow protected paths:` comma-separated prefix/path list (supporting plain or bold markdown labels) from ticket files read off `origin/main` (default `[]`).
   - Replace/expand `findDisallowedTicketChanges` into a unified changed-file guard checking both other **ticket** files and sensitive control-plane paths (`.github/`, `factory/`, `agents.md`, `.agents/`, `.npmrc`, `package.json`, `package-lock.json`, `docs/package.json`, `docs/package-lock.json`) unless matched by the ticket's `Allow protected paths:` entries (and always keeping other `.scratch/*/issues/` tickets blocked).
   - Run this guard **before** executing `npm run check` (and before `git push`) in `factory/runner.ts` so unauthorized changes to CI, skills, lockfiles, or orchestrator scripts never execute on the **runner**.
2. **Pre-push secret-leak diff brake**:
   - Add a zero-dependency scanner checking changed/added tracked & untracked worktree files before push for high-confidence secret patterns (GitHub PAT prefixes `github_pat_`, `ghp_`, `gho_`, `ghu_`, `ghs_`, `ghr_`, PEM private key headers `-----BEGIN ... PRIVATE KEY-----`, and common token/key headers).
   - Wire it into `factory/runner.ts` and `factory/review-threads.ts` (`push`) before committing/pushing, scrubbing matched secret values from reported reasons so logs never leak them.
3. **Move `git` PAT auth from CLI `argv` to env vars**:
   - Update `runGit` in `factory/git.ts` to pass `http.https://github.com/.extraheader` via `GIT_CONFIG_COUNT=1`, `GIT_CONFIG_KEY_0`, and `GIT_CONFIG_VALUE_0` environment variables instead of `-c ...` CLI flags (preserving secret scrubbing on errors), and consolidate `factory/review-threads.ts` onto that shared `runGit` helper instead of maintaining a duplicate implementation.

## Code & files touched

- `factory/tickets.ts` — parse `Allow protected paths:` into `Ticket.allowProtectedPaths: string[]`; add protected-path + disallowed-ticket helper (`findDisallowedChanges` or equivalent).
- `factory/tickets.test.ts` — unit tests for `Allow protected paths:` parsing and protected-path guard rules (default deny, explicit opt-in, path normalization, always blocking other tickets).
- `factory/git.ts` — switch `runGit` `githubToken` extraheader from CLI `-c` arg to `GIT_CONFIG_COUNT`/`GIT_CONFIG_KEY_0`/`GIT_CONFIG_VALUE_0` env vars; export helper for building sanitized git auth env and/or pre-push secret scan (or new `factory/security.ts`).
- `factory/git.test.ts` — unit tests covering `GIT_CONFIG_*` auth env construction and pre-push secret scanner detection/scrubbing without touching real git remotes or secrets.
- `factory/runner.ts` — enforce protected-path diff guard **before** `runCheck`, run pre-push secret scan before `pushBranch`, and handle failures cleanly as `blocked` without opening a PR.
- `factory/runner.test.ts` — unit tests verifying protected-path changes fail *before* `runCheck` is invoked, `Allow protected paths:` opt-in allows scoped changes while still blocking unlisted protected paths/tickets, and secret leaks block before push.
- `factory/review-threads.ts` — reuse the shared `runGit` helper from `factory/git.ts` (using `GIT_CONFIG_*` env vars instead of `-c` CLI args), and enforce the pre-push secret scan in `pushFactoryPullRequestFixes`.
- `.scratch/factory-security-hardening/issues/01-control-plane-and-secret-brakes.md` — mark `Status: done` in the PR.

## Acceptance criteria

- [ ] `parseTicket` parses `Allow protected paths:` into `allowProtectedPaths` (defaulting to `[]`), and existing ticket fixtures remain compatible.
- [ ] Unauthorized edits to `.github/`, `factory/`, `agents.md`, `.agents/`, `.npmrc`, `package.json`, `package-lock.json`, `docs/package.json`, or `docs/package-lock.json` abort `factory start` as `blocked` **before** `npm run check` runs.
- [ ] Tickets with `Allow protected paths:` on `origin/main` can edit only those listed paths while all other control-plane paths and other `.scratch/*/issues/` tickets remain blocked.
- [ ] Both `factory/runner.ts` and `factory/review-threads.ts` run the pre-push secret scanner before pushing, abort on matches, and scrub secret literals from logs/errors.
- [ ] Neither `factory/git.ts` nor `factory/review-threads.ts` passes `http.https://github.com/.extraheader` on `git`'s CLI `argv`; `GIT_CONFIG_*` env vars are used instead.
- [ ] `npm run check` passes with deterministic unit tests covering all new guards.
- [ ] This ticket file is updated to `Status: done` in its own PR.
