# 01: Sandbox-safe, state-aware section inspector with ARIA snapshots

**What to build:** Rewrite the single-section visual inspection command directly on Playwright and the shared virtual-origin harness so AI agents can inspect **Core** sections completely inside the sandbox, verify structure cheaply in text via native YAML ARIA snapshots before spending vision tokens on PNGs, and capture interactive, Top Layer, high-contrast, and right-to-left states—while removing the redundant external Playwright CLI wrapper, legacy loopback fixture server, and Playwright alpha override.

**Blocked by:** None (can start immediately)

**Status:** done

- [x] The section inspection command runs through the shared virtual-origin route interceptor with zero loopback port binding and zero external network calls, passing cleanly inside the agent sandbox.
- [x] CLI flags are parsed strictly with Node's built-in argument parser (`strict: true`), preserving `--section` (and positional `#anchor`), `--theme=light|dark`, `--viewport=WxH`, `--browser=chromium|firefox|webkit`, and `--out=<path>`, and failing with clear errors on unknown or malformed flags.
- [x] A `--snapshot` mode prints Playwright's native compact YAML accessibility snapshot (`ariaSnapshot()`) for the target section after applying requested theme, direction, or interactive states, without requiring a screenshot file.
- [x] Interactive and accessibility mode flags work cleanly before capture or snapshot: `--hover=<selector>` (waits for CSS transitions), `--focus=<selector>` (triggers genuine keyboard `:focus-visible` focus), `--open=<selector>` (opens `<dialog>`, `[popover]`, or `<details>`, waits for transitions, and automatically captures the full viewport for Top Layer `<dialog>` or `[popover]` overlays instead of clipping to the section box), `--forced-colors` (`forcedColors: "active"`), and `--dir=ltr|rtl`.
- [x] Screenshot mode preserves the concise single-line output summary and soft budget warnings (`250 KiB` / `1600px`), writing default captures into a gitignored `.inspect/` directory (with git, formatter, and linter ignore rules updated from `.playwright-cli/` to `.inspect/`).
- [x] The standalone external Playwright CLI devDependency, the legacy loopback fixture server helper, and the `playwright-core` alpha override are removed, and `playwright` is updated to its latest stable release.
- [x] Automated unit tests and sandbox-safe headless Chromium smoke tests (covering argument validation, `--snapshot` output, and interactive/Top-Layer captures) run inside `npm run check`, and the full repository gate passes.

## Comments

- Implemented and merged on `feat/core-verification-hardening` in `103b9cd` / `9ae77f9` (review fixes in `48b3f24`).
