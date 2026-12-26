# 02: Adopt Oxlint across TypeScript and Astro scripts

**What to build:** Adopt `oxlint` as the fast Rust-native linter for TypeScript, JavaScript, and Astro frontmatter and inline script blocks across the repository, enforcing `correctness` and `suspicious` rules plus function declarations (`func-style`) inside the primary repository gate, resolving existing lint findings cleanly, and retiring the hand-rolled regular-expression arrow-function test without losing coverage.

**Blocked by:** None (can start immediately)

**Status:** done

- [x] `oxlint` is installed as a root development dependency, and the root lockfile is verified to include Linux `x64-gnu` optional native bindings so Linux CI installs cleanly under `npm ci`
- [x] A root Oxlint configuration (validated against the installed package's JSON schema) enables Node, browser, and Astro environments, sets `correctness` and `suspicious` categories to `error`, configures `func-style` to enforce `declaration` (without enabling `allowArrowFunctions`), and ignores generated build outputs, Astro caches, dependency trees, worktrees, review output, scratch folders, and Playwright temporary artifacts
- [x] A `lint:js` root npm script runs `oxlint --deny-warnings .` and is wired into the canonical `check` script
- [x] Existing lint findings surfaced across scripts, tests, and Astro documentation pages (including named function expressions in rendered tests and inner declarations or trailing semicolons in Astro scripts) are fixed cleanly without blanket rule suppressions
- [x] Negative verification confirms `oxlint` rejects a named arrow function in both a TypeScript module and an Astro frontmatter/script block before removing the hand-rolled regular-expression arrow-function test from the repository contract suite
- [x] The full repository gate (`npm run check`) passes cleanly with zero warnings

## Comments

- Implemented and merged on `feat/tooling-oxc-and-css-contracts` in `0831ab0` (review fixes in `6e25bc4`).
