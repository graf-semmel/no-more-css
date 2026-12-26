# 03: Local and CI ShellCheck integration and PR 1 tooling documentation

**What to build:** Close the local-versus-CI parity gap for shell script linting by running ShellCheck opportunistically during local script checks and strictly in the primary Linux CI workflow, and update the repository coding standards and verification documentation to reflect the hardened LightningCSS contracts, `oxlint`, ShellCheck, and the rationale for intentionally omitting Stylelint and ESLint.

**Blocked by:** 01: LightningCSS warning gates, nested-declaration traversal, and CSS hygiene; 02: Adopt Oxlint across TypeScript and Astro scripts

**Status:** done

- [x] The `lint:scripts` root npm script runs Bash syntax checking (`bash -n`) and also runs `shellcheck` across repository shell scripts whenever `shellcheck` is installed locally on `PATH`, without failing environments that lack `shellcheck`
- [x] The primary Linux CI check workflow adds a blocking step that runs `shellcheck` on repository shell scripts (leveraging the preinstalled `shellcheck` binary on `ubuntu-latest` with zero npm dependencies)
- [x] Repository shell scripts pass both `bash -n` and `shellcheck` with zero warnings
- [x] Coding standards and verification documentation are updated to describe `oxlint` (`lint:js`), LightningCSS warning enforcement, `nested-declarations` and source duplicate-declaration checks, documentation CSS AST hygiene, and local/CI ShellCheck, along with a concise rationale for keeping LightningCSS contracts instead of Stylelint and Oxc tools instead of ESLint
- [x] Domain glossary remains strictly scoped to CSS framework vocabulary and no unnecessary ADR is created
- [x] The full repository gate (`npm run check`) passes cleanly

## Comments

- Implemented and merged on `feat/tooling-oxc-and-css-contracts` in `8d83fe8`. Note: `shellcheck` is not installed locally; script audit and stubbed pass/fail propagation verified, with actual ShellCheck enforced on Linux CI.
