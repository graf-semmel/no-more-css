# 06: Review-thread fix skill (fix-review-threads)

Status: ready
Blocked by: 02 (Set up repository feedback loops), 03 (Tracer bullet — factory start runs one ready ticket to a green PR)
Spec: `.scratch/software-factory-v0/spec.md`

## What to build

Create the `fix-review-threads` skill (and its zero-dependency TypeScript helper under `factory/`) for the second factory **task**: fix unresolved review threads across open factory PRs (`factory/` branch prefix from `factory/config.json`) in isolated worktree checkouts, enforce a strict two-round **brake** per thread using `<!-- factory-fix -->` comment markers, verify `npm run check` passes before pushing fixes or posting replies, **never resolve** threads, and flag outdated threads via both a thread reply and CLI summary without patching code.

## Code & files touched

- `.agents/skills/fix-review-threads/SKILL.md` — skill instructions and invocation procedure (single invocation at a time, clean checkout per PR, `check` before push/reply, never resolve).
- `factory/review-threads.ts` — zero-dependency helper (run directly by Node) to list open PRs matching `branchPrefix`, query unresolved review threads (`isOutdated` + comments) via `gh api graphql`, count `<!-- factory-fix -->` markers per thread, enforce single-invocation lock, and post replies.
- `factory/review-threads.test.ts` — unit tests via `node --test` covering factory branch filtering, `<!-- factory-fix -->` round counting (including 2-round cap / 3rd-round refusal), and outdated thread classification without touching git or GitHub.
- `.scratch/software-factory-v0/issues/06-fix-review-threads-skill.md` — mark `Status: done` in the PR.

## Acceptance criteria

- [ ] Only open PRs whose head branch starts with `factory/` (from `factory/config.json`) are processed; non-factory PRs are left untouched.
- [ ] Single-invocation guard prevents two concurrent `fix-review-threads` runs.
- [ ] Each in-scope PR is checked out in an isolated worktree so the developer's working copy stays clean.
- [ ] Every agent thread reply embeds `<!-- factory-fix -->`; threads with `>= 2` prior `<!-- factory-fix -->` replies are refused (no code edits, reported in CLI summary).
- [ ] Outdated review threads are never patched; the skill posts a short reply flagging the thread as outdated (without resolving) and includes it in the CLI summary.
- [ ] For active threads within the 2-round cap, `npm run check` passes before pushing fix commits and posting thread replies; threads are **never resolved** by the agent.
- [ ] Unit tests in `factory/review-threads.test.ts` pass via `npm run check` without touching git or GitHub.
- [ ] This ticket file is updated to `Status: done` in its own PR.
