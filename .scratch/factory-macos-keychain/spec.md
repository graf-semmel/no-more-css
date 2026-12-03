# Factory macOS Keychain GitHub Token

## Overview

Allow the Software Factory orchestrator (`factory/cli.ts` and `factory/review-threads.ts`) to read the repo-scoped GitHub PAT directly from the macOS `login` Keychain so developers can retire plaintext `factory/.state/env.sh` without compromising [ADR 0001](../../docs/adr/0001-orchestrator-boundary-and-tooling.md).

## Design Decisions

1. **Resolution order & command scope**
   - Check environment variables first: `FACTORY_GITHUB_TOKEN` → `GITHUB_TOKEN` → `GH_TOKEN`.
   - When unset in env, fall back to macOS Keychain on `process.platform === "darwin"` if `githubTokenKeychain` is configured in `factory/config.json`.
   - `factory start` stays **strict**: if neither env nor Keychain provides a token, fail fast with an actionable error message and never fall back to a personal `gh` OAuth token.
   - `factory status`, `factory unblock`, and `factory/review-threads.ts` resolve env → Keychain first:
     - If the Keychain entry is not found (e.g., `security` exit code `44` / `could not be found`), silently fall back to `gh` default auth.
     - If the Keychain lookup fails for another reason (e.g., locked Keychain or 5-second timeout), emit a one-line warning to `stderr` and fall back to `gh` default auth.

2. **Dedicated Keychain entry & configuration**
   - Store non-secret lookup metadata in `factory/config.json`:
     ```json
     "githubTokenKeychain": {
       "service": "no-more-css-factory-github-token",
       "account": "factory"
     }
     ```
   - Read-only lookup via `/usr/bin/security find-generic-password -a <account> -s <service> -w` with a 5-second timeout using `execFile` (never invoking a shell).
   - Keep this Keychain item dedicated to the repo-scoped fine-grained PAT (separate from `gh:github.com`) so broad personal OAuth tokens are never pulled automatically.

3. **Provisioning UX & retiring `factory/.state/env.sh`**
   - Keep the orchestrator read-only against Keychain (no `factory auth set` subcommand).
   - When `factory start` cannot find a token, include both `FACTORY_GITHUB_TOKEN` and the exact hidden-prompt Keychain command in the error message:
     ```bash
     security add-generic-password -U -a factory -s no-more-css-factory-github-token -w
     ```
   - Once migrated, developers can delete `factory/.state/env.sh`.

## Invariants

- **Zero-token isolation ([ADR 0001](../../docs/adr/0001-orchestrator-boundary-and-tooling.md))**: Headless `agy` runs continue to receive no GitHub tokens (`GITHUB_TOKEN`, `GH_TOKEN`, `FACTORY_GITHUB_TOKEN`, and matching secret env vars stripped).
- **Secret scrubbing**: Never print, log, or leak a resolved token in stdout, stderr, error messages, or git arguments.
- **Zero external dependencies**: Uses only Node built-ins (`node:child_process`, etc.) and macOS `/usr/bin/security`.
- **Deterministic tests**: Unit tests use injectable Keychain lookup stubs and never touch the host macOS Keychain.
