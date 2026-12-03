# 01: Read factory GitHub token from macOS Keychain

Status: ready
Blocked by: None
Spec: `.scratch/factory-macos-keychain/spec.md`

## What to build

Add macOS Keychain fallback resolution for the repo-scoped factory GitHub token across `factory/cli.ts` (`start`, `status`, `unblock`) and `factory/review-threads.ts` (`list`, `checkout`, `push`, `reply`), configured via `githubTokenKeychain` in `factory/config.json`:

- Check `FACTORY_GITHUB_TOKEN` → `GITHUB_TOKEN` → `GH_TOKEN` first; when absent on `darwin` with `githubTokenKeychain` configured, query `/usr/bin/security find-generic-password -a <account> -s <service> -w` with a 5-second timeout (using `execFile`, no shell).
- Keep `factory start` strict: fail fast with an actionable error showing both `FACTORY_GITHUB_TOKEN` and `security add-generic-password -U -a <account> -s <service> -w` when no token is found (or if Keychain lookup errors/times out).
- Keep `factory status`, `factory unblock`, and `factory/review-threads.ts` optional: silently fall back to `gh` default auth if the Keychain item is not found (exit code `44` / `could not be found`), or log a one-line warning to `stderr` and fall back to `gh` default auth on locked Keychain / timeout / unexpected lookup error.
- Preserve [ADR 0001](../../../docs/adr/0001-orchestrator-boundary-and-tooling.md) zero-token isolation for headless `agy` runs and keep all unit tests deterministic without invoking the real Keychain.

## Code & files touched

- `factory/config.json` — add non-secret `githubTokenKeychain: { "service": "no-more-css-factory-github-token", "account": "factory" }`.
- `factory/github.ts` — add `GitHubTokenKeychainConfig`, `readMacOsKeychainPassword` (using `/usr/bin/security` with `execFile` and 5s timeout, distinguishing item-not-found from locked/timeout/error), and Keychain-aware token resolvers (`resolveFactoryGitHubTokenWithKeychain` and `resolveOptionalFactoryGitHubTokenWithKeychain` or equivalent with injectable options) preserving env precedence and actionable setup instructions.
- `factory/runner.ts` — extend `FactoryConfig` and `loadConfig` to validate optional `githubTokenKeychain` (`service` and `account` must be non-empty strings when provided); wire Keychain-aware token resolution into `startFactory`, `getFactoryStatus`, and `unblockTicket`.
- `factory/review-threads.ts` — load `factory/config.json` and use Keychain-aware optional token resolution for `list`, `checkout`, `push`, and `reply`.
- `factory/runner.test.ts` (and/or a dedicated `factory/github.test.ts`) — unit tests via `node --test` covering env-var precedence over Keychain, `darwin` Keychain fallback, non-`darwin` skip, missing config skip, item-not-found vs locked/timeout behavior for both required and optional resolvers, and `loadConfig` validation using injectable Keychain stubs.
- `.scratch/factory-macos-keychain/issues/01-macos-keychain-token.md` — mark `Status: done` in the PR.

## Acceptance criteria

- [ ] `factory/config.json` defines `githubTokenKeychain` with `service: "no-more-css-factory-github-token"` and `account: "factory"`.
- [ ] `FACTORY_GITHUB_TOKEN` / `GITHUB_TOKEN` / `GH_TOKEN` always take precedence over Keychain lookup.
- [ ] On `darwin`, when env vars are unset and `githubTokenKeychain` is configured, orchestrator commands read via `/usr/bin/security find-generic-password -a <account> -s <service> -w` with a 5-second timeout and no shell invocation.
- [ ] `factory start` never falls back to personal `gh` default auth; missing token or Keychain failure aborts cleanly with an error containing `security add-generic-password -U -a <account> -s <service> -w` (never leaking any token).
- [ ] `factory status`, `factory unblock`, and `factory/review-threads.ts` silently fall back to `gh` default auth when the Keychain entry is not found, and warn once to `stderr` before falling back when Keychain is locked or times out.
- [ ] Headless `agy` runs remain completely token-free (`GITHUB_TOKEN`, `GH_TOKEN`, and `FACTORY_GITHUB_TOKEN` stripped).
- [ ] Unit tests cover all Keychain resolution paths and `loadConfig` validation deterministically without calling real `/usr/bin/security`.
- [ ] `npm run check` passes.
- [ ] This ticket file is updated to `Status: done` in its own PR.
