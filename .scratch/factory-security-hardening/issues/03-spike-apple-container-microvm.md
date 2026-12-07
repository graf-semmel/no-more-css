# 03: Spike — Verify Apple container MicroVM runner

Status: draft
Blocked by: 01 (Control-plane protected paths, secret scan brake, and git env auth)
Spec: `.scratch/factory-security-hardening/spec.md`
Allow protected paths: factory/

> **Interactive session only — do NOT flip to `Status: ready` for `factory start`:**
> Just like the v0 `agy` spike (`software-factory-v0/01`), `container build` / `container run` requires outbound network (pulling `node:22-slim` and Linux `agy`) and access to `container-apiserver`, which headless Seatbelt blocks.
> Run this ticket in an **interactive session** after installing Apple `container` (`brew install --cask container`), running `container system start` once interactively, and confirming `container --version` works locally.

## What to build

Time-boxed spike (following the Ticket 01 spike pattern in `.scratch/software-factory-v0/issues/01-spike-agy-headless-assumptions.md`) verifying every runtime assumption for running Stage 1 (headless `agy`) and Stage 2 (offline `npm run check`) inside Apple `container` MicroVMs on macOS Apple Silicon (`arm64`):

1. **Service lifecycle & auto-start at login**:
   - Verify whether `brew services start container` (or a `~/Library/LaunchAgents/` plist) cleanly auto-starts `container-apiserver` after login once the initial kernel download has been accepted interactively, and verify how `factory` should probe readiness (`check-and-fail-closed`).
2. **Image & dependencies**:
   - Build a small `node:22-slim` (`arm64`, Debian `glibc`) OCI image with `git`, `ca-certificates`, `agy` Linux `arm64` binary, and pre-installed Linux `arm64` `node_modules` / `docs/node_modules` (from `package-lock.json` and `docs/package-lock.json` with `.npmrc` `ignore-scripts=true`).
   - Measure cold boot + `node` / `agy` startup latency.
3. **Stage 1 (`agy` inside MicroVM) isolation & auth**:
   - Verify dedicated Linux `agy` OAuth state volume mount works headlessly without `GEMINI_API_KEY` (preserving Antigravity subscription quota).
   - Verify whether `agy --sandbox` Linux kernel namespaces function inside an Apple `container` MicroVM (and if privileged/unprivileged user namespaces differ), confirming agent shell commands cannot access network or host paths (`~/.ssh`, host `$HOME`, Keychain, GitHub PATs) while `agy` itself reaches Google's API.
   - Verify `--output-format stream-json`, `--print-timeout`, `denied_actions`, and `AGY_ERROR` work identically inside the Linux container.
4. **Stage 2 (offline check MicroVM)**:
   - Verify exact offline network flag (e.g., `--network none` or isolated/no-network mode supported by Apple `container`) blocks all outbound DNS/TCP/HTTPS from test scripts.
   - Verify mounting only the worktree + Linux `node_modules` executes `npm run check` (`tsc --noEmit`, `astro build`, `prettier --check .`, `node --test`) cleanly under `npm run check`.
5. **Record findings**:
   - Document all verified flags, image details, login auto-start setup, auth bootstrap steps for humans, and any gotchas under `### Verified Apple container Spike Findings (Ticket 03)` in `.scratch/factory-security-hardening/spec.md`.

## Code & files touched

- `.scratch/factory-security-hardening/spec.md` — record verified Apple `container` CLI flags, login auto-start configuration (`brew services` vs. `launchd`), Linux `arm64` `agy` install/OAuth behavior, Stage 1 namespace/sandbox behavior, Stage 2 offline `npm run check` timings, and exact human OAuth setup command.
- `factory/Containerfile` *(optional draft if verified during spike, or left to Ticket 04 if keeping spike spec-only)*.
- `.scratch/factory-security-hardening/issues/03-spike-apple-container-microvm.md` — mark `Status: done` in the PR.

## Acceptance criteria

- [ ] Verified exact Apple `container` CLI version, readiness check command, login auto-start setup (`brew services` vs. `launchd` LaunchAgent), volume mount syntax, and offline network isolation flag (`Stage 2`) on macOS `arm64`.
- [ ] Verified Linux `arm64` `agy` runs headlessly inside `node:22-slim` with OAuth volume auth, `--output-format stream-json`, and no host filesystem/Keychain/SSH/PAT visibility.
- [ ] Verified Stage 1 inner `agy --sandbox` behavior (Linux namespaces inside Apple `container` MicroVM) and documented exact security properties and caveats.
- [ ] Verified Stage 2 offline MicroVM runs `npm run check` (`tsc`, `astro build`, `prettier`, `node --test`) cleanly with zero credentials and zero outbound network.
- [ ] All findings and the human 1-time OAuth init command are written into `.scratch/factory-security-hardening/spec.md`.
- [ ] `npm run check` passes.
- [ ] This ticket file is updated to `Status: done` in its own PR.
