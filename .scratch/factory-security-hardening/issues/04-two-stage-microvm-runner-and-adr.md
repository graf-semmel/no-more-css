# 04: Two-stage MicroVM runner integration and ADR

Status: draft
Blocked by: 02 (Harden review-threads and GitHub Actions CI), 03 (Spike — Verify Apple container MicroVM runner)
Spec: `.scratch/factory-security-hardening/spec.md`
Allow protected paths: factory/

> **Note:** Keep `Status: draft` until Ticket 03 spike findings are merged into `spec.md` and the human OAuth volume is initialized.

## What to build

Integrate the two-stage Apple `container` MicroVM **runner** into `factory/` with strict fail-closed enforcement and record the architectural decision:

1. **Container image & MicroVM runner module (`factory/Containerfile`, `factory/microvm.ts`)**:
   - Commit the verified `factory/Containerfile` (`node:22-slim` `arm64`, Linux `arm64` `agy`, `.npmrc`-compliant `npm ci` dependencies) and `factory/config.json` MicroVM settings (image tag, OAuth volume name/path, network mode).
   - Build `factory/microvm.ts` with pure command builders and injectable execution wrappers for:
     - `assertMicroVmAvailable`: verifies Apple `container` CLI + running `container-apiserver` system service and required image/OAuth volume; fails fast immediately with an actionable message (`run: container system start`) when stopped or unavailable — never silently downgrading to host execution and never starting/stopping host system services on demand.
     - **Stage 1 (Agent MicroVM)**: spawns `agy --sandbox` inside an ephemeral Apple `container` MicroVM with only the isolated worktree, read-only skills, and dedicated Linux OAuth volume (keeping inner Linux kernel namespaces active to block shell outbound network and OAuth volume reads while `agy` talks to Google's API); streams `stream-json` stdout/stderr straight to the **orchestrator**'s `observability.ts` recorder and enforces run timeout / container kill (`container kill` / `container rm`).
     - **Stage 2 (Offline Check MicroVM)**: spawns `npm run check` inside a separate ephemeral offline (`--network none` or verified equivalent from Ticket 03) MicroVM mounting only the worktree with zero credentials or host paths.
2. **Wire Stage 1 & Stage 2 into orchestrator entrypoints**:
   - Update `factory/runner.ts` (`executeTicketWithDeps`) to invoke Stage 1 for `agy` and Stage 2 for the post-exit `check` **brake**, enforcing fail-closed behavior when `container` is unavailable.
   - Update `factory/review-threads.ts` (`pushFactoryPullRequestFixes`) to execute `npm run check` inside the Stage 2 offline MicroVM instead of unsandboxed host `spawn`.
3. **Deterministic unit tests (`factory/microvm.test.ts` + updates to `runner.test.ts` / `review-threads.test.ts`)**:
   - Unit-test Stage 1 and Stage 2 argv construction (verifying inner `--sandbox` on Stage 1 `agy`, zero token/SSH/Keychain mounts, offline check flag, OAuth volume mount, worktree mount), fail-closed abort with `run: container system start` (and no host service start/stop calls) when `container` is unavailable, and timeout termination without requiring live `container` execution in CI.
4. **Architecture Decision Record (`docs/adr/0005-microvm-runner-and-control-plane-guards.md`)**:
   - Record why the factory uses a two-stage Apple `container` MicroVM **runner** + control-plane protected-path guards + fail-closed `trustedReviewers`, alternatives considered (host Seatbelt only, OrbStack/Docker, host-side check), and operational consequences.

## Code & files touched

- `factory/Containerfile` — reproducible Debian `node:22-slim` `arm64` image definition for Stage 1 & Stage 2 MicroVMs.
- `factory/config.json` — MicroVM runner configuration section.
- `factory/microvm.ts` — availability probe, fail-closed checks, Stage 1 agent MicroVM launcher, Stage 2 offline check MicroVM launcher, cleanup helpers.
- `factory/microvm.test.ts` — deterministic unit tests for MicroVM command builders, fail-closed probe behavior, and isolation invariants.
- `factory/runner.ts` & `factory/runner.test.ts` — wire Stage 1 + Stage 2 MicroVMs into `factory start` and add unit coverage.
- `factory/review-threads.ts` & `factory/review-threads.test.ts` — wire Stage 2 offline check MicroVM into `push` and add unit coverage.
- `docs/adr/0005-microvm-runner-and-control-plane-guards.md` — new ADR (next available number after `0001`–`0004`) following `docs/agents/domain.md` and `ADR-FORMAT.md`.
- `.scratch/factory-security-hardening/issues/04-two-stage-microvm-runner-and-adr.md` — mark `Status: done` in the PR.

## Acceptance criteria

- [ ] `factory start` runs `agy --sandbox` inside an ephemeral Stage 1 Apple `container` MicroVM with zero host filesystem/SSH/Keychain/PAT access, and runs `npm run check` inside a separate Stage 2 completely offline MicroVM.
- [ ] `factory/review-threads.ts push` runs `npm run check` inside the Stage 2 offline MicroVM.
- [ ] If Apple `container` CLI/service is unavailable, both `factory start` and `review-threads.ts push` fail closed immediately with an actionable `run: container system start` message, never start/stop host system services on demand, and never fall back to host Seatbelt or unsandboxed host `npm run check`.
- [ ] `docs/adr/0005-microvm-runner-and-control-plane-guards.md` is recorded following the repo's ADR format.
- [ ] `npm run check` passes (`tsc --noEmit`, `build:docs`, `format:check`, `node --test`) without requiring live Apple `container` in CI.
- [ ] This ticket file is updated to `Status: done` in its own PR.
