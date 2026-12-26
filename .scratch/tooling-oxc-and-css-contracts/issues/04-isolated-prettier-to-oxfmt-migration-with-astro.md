# 04: Isolated Prettier-to-Oxfmt migration with Astro formatting enabled (PR 2)

**What to build:** In a dedicated formatting-only pull request after PR 1 lands, replace Prettier with `oxfmt` plus the Rust Astro compiler package (`@astrojs/compiler-rs`), enable Astro formatting alongside TypeScript, CSS, JSON, and Markdown while preserving existing formatting conventions, verify that formatted documentation pages and live previews build cleanly, and update formatting references in repository documentation.

**Blocked by:** 01: LightningCSS warning gates, nested-declaration traversal, and CSS hygiene; 02: Adopt Oxlint across TypeScript and Astro scripts; 03: Local and CI ShellCheck integration and PR 1 tooling documentation

**Status:** done

- [x] Prettier and its configuration and ignore files are removed from the root package; `oxfmt` and `@astrojs/compiler-rs` are installed as root development dependencies
- [x] The root lockfile is verified to include Linux `x64-gnu` optional native bindings for `oxfmt` and `@astrojs/compiler-rs` so Linux CI installs cleanly under `npm ci`
- [x] A root Oxfmt configuration (validated against the installed package's JSON schema) preserves existing formatting settings (80-character print width, 2-space indentation, semicolons, double quotes, ES5 trailing commas), enables Astro formatting (`astro: true`), and excludes `**/package-lock.json`, generated build and Astro directories, the generated 18-hue color-palette directory, scratch folders, worktrees, review output, and Playwright temporary artifacts
- [x] The `format` and `format:check` root npm scripts run `oxfmt .` and `oxfmt --check .` respectively
- [x] Running `npm run format` formats the repository cleanly—including all Astro documentation pages—and the resulting diff is reviewed to confirm source-as-textbook Baseline 2024+ CSS readability and intact Astro preview/code-snippet rendering
- [x] Compiled **Core**, **Component**, **Layout**, and optional colors CSS outputs remain behaviorally and visually unchanged
- [x] Coding standards and verification documentation are updated to reference Oxfmt (including Astro formatting) instead of Prettier
- [x] The full repository gate (`npm run check`, including `build:docs` and `format:check`) passes cleanly

## Comments

- Implemented and merged on `feat/tooling-oxc-and-css-contracts` in `ead84e9` (combined into the single integration branch per user request).
