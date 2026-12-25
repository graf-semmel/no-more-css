# 02: Free Linux cross-browser CI workflow

**What to build:** Add a dedicated, path-filtered Linux GitHub Actions workflow on `ubuntu-latest` that executes the canonical cross-browser rendered suite (`test:browsers`) across Chromium, Firefox, and WebKit as a blocking quality guardrail whenever stylesheet sources, tests, root package manifests, or the workflow itself change—plus manual workflow dispatch—while keeping the fast primary check workflow untouched.

**Blocked by:** None (can start immediately)

**Status:** done

- [x] Dedicated cross-browser GitHub Actions workflow runs on `ubuntu-latest` for `pull_request`, `push` to `main` (path-filtered to stylesheet sources, test directories, root package manifests, and the workflow file), and `workflow_dispatch`
- [x] Workflow uses minimal read-only permissions, cancels superseded pull-request runs via concurrency groups, and pins third-party actions to commit SHAs matching the primary check workflow
- [x] Workflow installs root dependencies only (skipping docs dependencies and docs builds), compiles stylesheets, installs Chromium, Firefox, and WebKit with system dependencies without caching browser binaries, and runs `npm run test:browsers`
- [x] Any Chromium, Firefox, or WebKit failure fails the workflow (no `continue-on-error`)
- [x] Formatting and full repository checks (`npm run check`) pass cleanly

## Comments

- Merged on `feat/verification-sandbox-ci-and-visual-review` at `34548de`.
