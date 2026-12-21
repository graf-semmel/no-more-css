# 02: Harden review-threads and GitHub Actions CI

Status: ready
Blocked by: 01 (Control-plane protected paths, secret scan brake, and git env auth)
Spec: `.scratch/factory-security-hardening/spec.md`
Allow protected paths: factory/, .agents/, .github/

## What to build

Protect the `/fix-review-threads` **task** against public-repo indirect prompt injection (`OWASP ASI01`) and harden GitHub Actions workflows against mutable tag / unpinned install supply-chain risks:

1. **Fail-closed `trustedReviewers` allowlist (`factory/config.json` & `factory/runner.ts`)**:
   - Add `"trustedReviewers": ["graf-semmel"]` to `factory/config.json` and unconditionally validate in `loadConfig` (`factory/runner.ts`) that `trustedReviewers` is a non-empty array of non-empty GitHub logins (throwing fail-closed if missing, non-array, empty, or containing invalid entries).
2. **Untrusted-thread isolation & data demarcation (`factory/review-threads.ts` & `.agents/skills/fix-review-threads/SKILL.md`)**:
   - Classify any unresolved review thread where any comment has a `null` author or an `authorLogin` not in `trustedReviewers` as `untrusted` (separately from `actionable`, `outdated`, and `capReached`).
   - Redact/omit `untrusted` comment bodies from both `list --json` and formatted text summaries so untrusted prompt-injection text never enters the LLM context; report only thread ID, location, author login(s), and classification.
   - Refuse `reply` on `untrusted` threads.
   - Demarcate trusted comment text in structured output / formatting with `<untrusted_review_comment author="...">...</untrusted_review_comment>` boundaries, and update `.agents/skills/fix-review-threads/SKILL.md` so the agent skips `untrusted` threads and treats tagged comment bodies strictly as data.
   - Apply the Ticket 01 protected-path guard (`allowProtectedPaths: []` for review-thread pushes) **before** `runCheckCommand` in `pushFactoryPullRequestFixes`, and strip secret env vars with `sanitizeAgentEnv` when spawning the check command.
3. **GitHub Actions pinning & lockfile enforcement**:
   - Pin `actions/checkout`, `actions/setup-node`, `actions/configure-pages`, `actions/upload-pages-artifact`, and `actions/deploy-pages` in `.github/workflows/check.yml` and `.github/workflows/main.yml` to immutable full 40-char commit SHAs (keeping `# v4` / `# v3` comments for readability).
   - Update `.github/workflows/main.yml` to use `npm ci` instead of `npm install` and `cache-dependency-path: "./docs/package-lock.json"`.

## Code & files touched

- `factory/config.json` — add `"trustedReviewers": ["graf-semmel"]`.
- `factory/runner.ts` — extend `FactoryConfig` and `loadConfig` validation for `trustedReviewers`.
- `factory/runner.test.ts` — unit tests validating `trustedReviewers` config loading (missing/empty/invalid rejection).
- `factory/review-threads.ts` — add `untrusted` classification, `isTrustedReviewThread` helper, comment body redaction for untrusted threads, `<untrusted_review_comment>` demarcation, `validateReplyAction` refusal on untrusted threads, protected-path brake + `sanitizeAgentEnv` in `pushFactoryPullRequestFixes`.
- `factory/review-threads.test.ts` — deterministic unit tests covering trusted vs untrusted/null authors, JSON/text redaction (verifying injected prompt text is stripped), `<untrusted_review_comment>` data-tag wrapping on trusted comments, `validateReplyAction` refusal, and `push` protected-path rejection before check execution.
- `.agents/skills/fix-review-threads/SKILL.md` — document `untrusted` thread handling (skip & never reply) and `<untrusted_review_comment>` data demarcation.
- `.github/workflows/check.yml` — pin actions to immutable commit SHAs.
- `.github/workflows/main.yml` — pin actions to immutable commit SHAs, switch `npm install` to `npm ci`, and point `cache-dependency-path` at `./docs/package-lock.json`.
- `.scratch/factory-security-hardening/issues/02-harden-review-threads-and-ci.md` — mark `Status: done` in the PR.

## Acceptance criteria

- [ ] `factory/config.json` specifies `"trustedReviewers": ["graf-semmel"]`, validated fail-closed by `loadConfig`.
- [ ] Any thread containing a comment from an unlisted or `null` author is classified `untrusted`, its comment text is completely absent from `list --json` and text output, and `reply` refuses it.
- [ ] Trusted comment excerpts/bodies are wrapped in `<untrusted_review_comment author="...">...</untrusted_review_comment>` data tags (verified by unit tests), and `.agents/skills/fix-review-threads/SKILL.md` instructs the agent to skip `untrusted` threads and treat tagged bodies strictly as data.
- [ ] `pushFactoryPullRequestFixes` blocks unauthorized control-plane/ticket edits before running checks and runs checks under `sanitizeAgentEnv`.
- [ ] All GitHub Actions in `.github/workflows/check.yml` and `.github/workflows/main.yml` use full 40-char commit SHAs, and `main.yml` uses `npm ci`.
- [ ] `npm run check` passes (all new unit tests green, valid workflow YAML).
- [ ] This ticket file is updated to `Status: done` in its own PR.
