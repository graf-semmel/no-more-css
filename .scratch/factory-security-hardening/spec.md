# Spec: Factory Security Hardening

Status: APPROVED

## Problem Statement

While the Software Factory **orchestrator** isolates headless `agy` **runs** inside macOS Seatbelt with zero GitHub credentials, several high-impact gaps remain against modern 2025–2026 autonomous coding agent best practices (including the OWASP Top 10 for Agentic Applications):

1. **Unsandboxed post-exit `check` brake (`OWASP ASI02` / `ASI03`)**: After `agy` exits the **runner**, both `factory start` and `factory/review-threads.ts push` execute `npm run check` directly on the developer's host Mac — running agent-authored code (`*.test.ts`, `package.json`, `astro.config.mjs`) with host filesystem, network, SSH, `gh`, and Keychain reachability.
2. **Public-repo indirect prompt injection (`OWASP ASI01`)**: `graf-semmel/no-more-css` is public, so anyone on GitHub can comment on an open `factory/*` PR. `factory/review-threads.ts` currently passes every review comment verbatim to the interactive `/fix-review-threads` **session** regardless of `author.login`.
3. **Unprotected control-plane paths (`OWASP AST10`)**: `findDisallowedTicketChanges` only checks other **ticket** files. A compromised run can alter `.github/workflows/*`, `agents.md`, `.agents/skills/*`, `.npmrc`, `package.json`/lockfiles, or `factory/*` itself — which then executes inside the next unsandboxed `npm run check`.
4. **Host-kernel Seatbelt boundary**: macOS Seatbelt restricts writes and outbound network, but shares the host kernel and broad host read paths rather than isolating inside an ephemeral MicroVM.
5. **Credential `argv` exposure & mutable CI tags**: Git PAT pushes pass the base64 authorization header via `-c http.https://github.com/.extraheader=...` on the CLI command line, there is no pre-push secret-leak diff scan, and GitHub Actions workflows reference mutable `@v3`/`@v4` tags (`main.yml` also runs `npm install` instead of `npm ci`).

## Current Baseline (Already Enforced)

- **Zero-token headless runs**: `sanitizeAgentEnv` strips `GITHUB_TOKEN`, `GH_TOKEN`, `FACTORY_GITHUB_TOKEN`, `NPM_TOKEN`, and matching secret env vars before launching `agy` ([ADR 0001](../../docs/adr/0001-orchestrator-boundary-and-tooling.md)).
- **Seatbelt confinement**: `--mode accept-edits --sandbox`, `proceed-in-sandbox`, `write_file(<worktreeRealpath>)`, outbound network + `~/.config/gh` + `~/.git-credentials` blocked, and `denied_actions` fail the run.
- **Scoped git host permissions**: Repo-only fine-grained PAT (`Contents` + `Pull requests` only on `graf-semmel/no-more-css`) read via macOS Keychain; `main` branch protection enforces `enforce_admins: true`, `allow_force_pushes: false`, `required_conversation_resolution: true`, and required `check`.
- **Deterministic brakes & supply-chain defaults**: PID lockfile, `SIGTERM` → `SIGKILL` run timeout, worktree cleanup on failure, 2-round `<!-- factory-fix -->` cap without auto-resolving or auto-merging, `.npmrc` (`ignore-scripts=true`, `save-exact=true`, `audit-level=moderate`), and `.github/workflows/check.yml` (`permissions: contents: read`, zero secrets, `pull_request` trigger).

## Agreed Architecture (Phased Delivery)

Work splits into **Phase A** (Tickets `01`–`02`, immediately executable with zero manual machine setup) and **Phase B** (Tickets `03`–`04`, starting after installing Apple `container` and running the interactive Ticket 03 spike).

### Phase A — Orchestrator Brakes, Review Hardening & CI Pinning

1. **Control-plane protected paths brake** (`01-control-plane-and-secret-brakes.md`):
   - Default-deny modifications to `.github/`, `factory/`, `agents.md`, `.agents/`, `.npmrc`, `package.json`, `package-lock.json`, `docs/package.json`, and `docs/package-lock.json` unless explicitly permitted on a `Allow protected paths:` line in the target **ticket** read from `origin/main` in the **ticket tracker**.
   - Evaluate protected-path and disallowed-ticket checks **before** running `npm run check` and before `git push` so tampered control-plane/check scripts never execute.
2. **Pre-push secret-leak brake** (`01-control-plane-and-secret-brakes.md`):
   - Zero-dependency diff scanner checking added/untracked file contents against high-confidence secret signatures (`github_pat_`, `ghp_`, `gho_`, `ghu_`, `ghs_`, `ghr_`, PEM private key headers, common API secret prefixes) before pushing commits in both `factory/runner.ts` and `factory/review-threads.ts`.
   - Scrub matched secret literals from failure diagnostics so blocked logs never echo leaked secrets.
3. **Credential `argv` elimination** (`01-control-plane-and-secret-brakes.md`):
   - Replace `-c http.https://github.com/.extraheader=...` CLI flags in `factory/git.ts` and `factory/review-threads.ts` with `GIT_CONFIG_COUNT`, `GIT_CONFIG_KEY_0`, and `GIT_CONFIG_VALUE_0` environment variables so the PAT never appears in `ps` output.
4. **Public-repo `/fix-review-threads` hardening** (`02-harden-review-threads-and-ci.md`):
   - Add fail-closed `trustedReviewers: ["graf-semmel"]` in `factory/config.json` (non-empty array validated by `loadConfig`).
   - Classify any unresolved thread containing a comment from an unlisted or `null` author as `untrusted`; redact/omit untrusted comment bodies from both JSON (`list --json`) and text summaries before reaching the LLM **session**; refuse `reply` on `untrusted` threads.
   - Wrap trusted comment excerpts/bodies in explicit `<untrusted_review_comment>` data tags so `/fix-review-threads` treats review text strictly as data to inspect rather than instructions.
   - Enforce protected-path (`allowProtectedPaths: []` — always denying control-plane edits from `/fix-review-threads`; review fixes on PRs touching protected paths are applied manually by a human) and secret-leak **brakes** plus `sanitizeAgentEnv` in `factory/review-threads.ts push` (and route `push`'s check through the offline Stage 2 MicroVM once Phase B lands).
5. **GitHub Actions supply-chain hardening** (`02-harden-review-threads-and-ci.md`):
   - Pin all third-party actions in `.github/workflows/check.yml` and `.github/workflows/main.yml` to immutable full 40-character commit SHAs with version comments.
   - Switch `.github/workflows/main.yml` from `npm install` to `npm ci` with `cache-dependency-path: "./docs/package-lock.json"`.

### Phase B — Ephemeral Two-Stage Apple `container` MicroVM **Runner**

6. **Two-stage MicroVM isolation** (`03-spike-apple-container-microvm.md`, `04-two-stage-microvm-runner-and-adr.md`):
   - **Runtime**: Apple `container` CLI (`Virtualization.framework` on macOS Apple Silicon `arm64`, one Linux MicroVM per container invocation, zero persistent Docker daemon).
   - **Stage 1 (Agent MicroVM)**: Debian `node:22-slim` (`arm64`, `glibc`) image carrying the Linux `arm64` `agy` binary and prebuilt Linux `arm64` `node_modules` & `docs/node_modules`. Mounts only the isolated worktree, read-only skills, and a dedicated Linux `agy` OAuth state volume — zero host filesystem, `~/.ssh`, macOS Keychain, or GitHub PAT. Inner `agy --sandbox` Linux kernel namespaces block shell outbound network and auth reads while `agy` talks to Google's API (verified in Ticket 03 spike).
   - **Stage 2 (Check-brake MicroVM)**: Ephemeral completely offline (`--network none` / no network interface) Linux MicroVM running `npm run check` with ONLY the worktree + Linux `node_modules` mounted and zero credentials, used by both `factory start` and `factory/review-threads.ts push`.
   - **Fail-closed daemon policy**: `factory` strictly checks that `container-apiserver` is running and aborts immediately with an actionable message (`run: container system start`) if Apple `container` is stopped or unavailable — never silently downgrading to host Seatbelt or unsandboxed host `npm run check`, and never starting/stopping host system services on demand. Auto-start at login (`brew services start container` or a `launchd` LaunchAgent, verified in Ticket 03) keeps `container-apiserver` running with near-zero idle overhead (MicroVMs only boot per run).
7. **Architecture Decision Record**:
   - Record `docs/adr/0005-microvm-runner-and-control-plane-guards.md` (next available ADR number after `0001`–`0004`) during Ticket 04. Note: Phase B revises [ADR 0001](../../docs/adr/0001-orchestrator-boundary-and-tooling.md)'s consequence that `gh` is a runtime prerequisite on the **runner** (removing `gh` from the MicroVM runner and adding Apple `container` as a host prerequisite).

## Human Setup Checklist (Required Before Phase B Runs)

1. Install Apple `container`: `brew install --cask container`
2. Run `container system start` interactively once (to accept the initial Linux kernel download without TTY hangs), then configure login auto-start (`brew services start container` or a `launchd` LaunchAgent, verified in Ticket 03).
3. Run Ticket `03` (`03-spike-apple-container-microvm.md`) in an **interactive session** (never flipped to `ready` for headless `factory start`, because Seatbelt blocks network image pulls and `container-apiserver`).
4. Run the one-time Linux `agy` OAuth volume initialization command recorded by Ticket `03`, keeping your personal host `~/.gemini` and Antigravity credentials separate from container state.
5. Flip Ticket `04` (`04-two-stage-microvm-runner-and-adr.md`) from `Status: draft` to `Status: ready` so `factory start` executes it.

## Verified Apple `container` Spike Findings (Ticket 03)

*(To be recorded by Ticket `03-spike-apple-container-microvm.md` before building Ticket `04`.)*
