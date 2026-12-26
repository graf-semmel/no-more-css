# No More CSS: Lean Tooling Hardening — LightningCSS Contracts, Oxlint, Oxfmt & ShellCheck

Status: ready-for-agent
Labels: ready-for-agent

## Problem Statement

While `no-more-css` already maintains a remarkably lean toolchain built around LightningCSS, TypeScript, Prettier, Node's built-in test runner, and Playwright with `axe-core`, five concrete static-quality gaps remain across stylesheet contracts, scripts, and documentation formatting:

- **Silent LightningCSS warnings**: The CSS build pipeline and stylesheet contract analyzer run with strict syntax parsing, yet both discard non-throwing LightningCSS warnings (such as invalid pseudo-elements or unrecognized at-rules) instead of failing the build or contract suite.
- **Unchecked nested declarations and duplicate properties**: The stylesheet contract analyzer walks top-level style rules and keyframes, but skips LightningCSS `nested-declarations` nodes emitted inside `@starting-style` blocks, nested `@media` blocks, and declarations written after nested child rules—creating a blind spot where `!important` can slip through unchecked. In addition, accidental duplicate declarations in source CSS modules go undetected.
- **Unchecked documentation stylesheets**: Stylesheets owned by the documentation site outside the **Layout** copy-paste recipes bypass AST-level CSS hygiene checks and rely on partial regular-expression matching.
- **Fragile regex linting for TypeScript and Astro scripts**: The convention requiring named function declarations over named arrow functions is enforced by a hand-rolled regular-expression test covering only part of the codebase, while other TypeScript, Astro frontmatter, and inline script defects (unused code, inner declarations, suspicious constructs) have no dedicated linter.
- **Unformatted Astro templates and syntax-only shell checks**: Prettier currently skips Astro documentation pages (leaving 11 documentation templates without automated formatting), and shell script checks only verify Bash syntax rather than running static shell analysis across repository maintenance scripts.

## Solution

Harden the existing lean developer toolchain across **two clean, focused pull requests**—keeping LightningCSS as the single CSS parser (without adding Stylelint or ESLint bloat) and adopting the Rust-native Oxc tools (`oxlint` and `oxfmt`) alongside CI ShellCheck:

1. **Pull Request 1 — CSS Contract Hardening, Oxlint & ShellCheck**:
   - Fail both the CSS build pipeline and stylesheet contract analysis on any non-empty LightningCSS warning.
   - Extend stylesheet contract AST traversal to cover `nested-declarations` (closing the `@starting-style` and post-nesting `!important` gap) and add vendor-prefix-aware duplicate-declaration detection scoped to source CSS modules.
   - Extend AST-based CSS hygiene checks (`!important`, global `@property`, hyphen-less custom HTML tags, duplicate declarations, and LightningCSS warnings) to documentation stylesheets while continuing to permit unlayered consumer overrides on the documentation site.
   - Adopt `oxlint` to lint TypeScript, JavaScript, and Astro frontmatter and script blocks—enforcing function declarations via `func-style`, cleaning up existing findings, and retiring the hand-rolled regular-expression arrow-function check.
   - Run ShellCheck on repository shell scripts opportunistically during local script checks and strictly in the primary Linux CI workflow.
   - Update the repository coding standards and verification documentation to reflect the hardened toolchain and explain why Stylelint and ESLint are intentionally omitted.
2. **Pull Request 2 — Isolated Formatter Migration to Oxfmt (with Astro Support)**:
   - Replace Prettier with `oxfmt` in a dedicated formatting-only pull request so reformatting diffs never obscure logic or contract changes.
   - Enable Astro formatting in Oxfmt (paired with the required Rust Astro compiler package) so documentation templates receive the same automated formatting as TypeScript, CSS, JSON, and Markdown files.
   - Verify cross-platform native bindings in the lockfile so Linux CI installs cleanly, and update formatting references in repository documentation.

## User Stories

1. As a framework maintainer editing **Core**, **Component**, or **Layout** stylesheets, I want the CSS build pipeline to fail immediately whenever LightningCSS emits any warning, so that invalid pseudo-elements, unrecognized at-rules, or syntax anomalies never ship silently into distribution bundles.
2. As a framework maintainer validating individual CSS modules and documentation stylesheets, I want the stylesheet contract analyzer to fail on any LightningCSS warning during contract checks, so that non-bundled stylesheets receive the same warning enforcement as compiled distribution bundles.
3. As a framework author writing Baseline 2024+ CSS with `@starting-style`, nested `@media` queries, and native CSS nesting, I want the stylesheet contract analyzer to inspect `nested-declarations` nodes, so that `!important` declarations cannot bypass contract enforcement inside modern nested CSS constructs.
4. As a framework maintainer reviewing AI-authored or human-authored source CSS modules, I want accidental duplicate standard or custom property declarations within the same declaration block to fail contract tests, so that copy-paste mistakes and shadowed declarations are caught automatically before merge.
5. As a framework maintainer distributing Baseline 2024+ bundles compiled by LightningCSS, I want duplicate-declaration detection to distinguish vendor-prefixed properties from unprefixed properties and run on source modules rather than compiled distribution outputs, so that LightningCSS-generated vendor fallbacks (such as `-webkit-backdrop-filter` alongside `backdrop-filter`) never trigger false positives.
6. As a framework author nesting interactive states (such as hover or focus rules) inside a parent CSS rule, I want the duplicate-declaration check to evaluate each declaration block independently, so that overriding a property inside a nested child selector remains completely valid.
7. As a documentation maintainer editing documentation-site stylesheets outside the **Layout** recipe catalog, I want those stylesheets checked through the same LightningCSS AST hygiene rules (no `!important`, no global `@property`, no hyphen-less custom HTML tags, no duplicate declarations, no LightningCSS warnings) while still permitting unlayered consumer overrides, so that documentation CSS stays clean and exemplifies the **Teaching layer** breakout model.
8. As a maintainer keeping tests clean and non-redundant, I want the partial CSS regular-expression check for hyphen-less custom tags in documentation recipe tests replaced by the AST-based hygiene check, while preserving Astro markup checks, so that there is one authoritative CSS AST check per concern.
9. As a developer maintaining TypeScript build scripts, visual review scripts, test suites, and Astro documentation helpers, I want a fast Rust-native linter (`oxlint`) running inside the primary repository gate, so that real JavaScript and TypeScript defects (correctness and suspicious patterns) are caught in milliseconds without ESLint plugin bloat.
10. As a maintainer enforcing the repository convention for named function declarations over named function expressions and arrow functions, I want `oxlint` to enforce `func-style` across all TypeScript, JavaScript, and Astro frontmatter and script blocks, so that the 65-line hand-rolled regular-expression test can be retired without losing coverage.
11. As a maintainer replacing the regular-expression check with `oxlint`, I want verification that `oxlint` catches named arrow functions inside both TypeScript modules and Astro frontmatter and script blocks before the old test is removed, so that no coverage regression occurs.
12. As a developer running the repository gate locally after adopting `oxlint`, I want existing lint findings across rendered tests and Astro documentation pages resolved cleanly rather than suppressed blindly, so that the codebase starts from a strict zero-warning baseline.
13. As a maintainer supporting repository worktree automation scripts, I want ShellCheck to run strictly in the primary Linux CI workflow and automatically during local script checks whenever ShellCheck is installed, so that quoting and shell portability bugs are caught without breaking local environments that lack ShellCheck.
14. As a human reviewer inspecting pull requests, I want the CSS contract hardening, Oxlint adoption, and ShellCheck integration shipped in a first pull request separate from the Prettier-to-Oxfmt formatter migration, so that functional and contract changes are reviewed cleanly without formatting diff noise.
15. As a developer formatting the repository, I want Prettier replaced by `oxfmt` preserving the existing formatting conventions (line width, indentation, semicolons, double quotes, and trailing commas), so that formatting stays fast, cohesive with `oxlint`, and visually consistent with existing source-as-textbook CSS and TypeScript.
16. As a documentation author maintaining Astro pages and components for the **Teaching layer**, I want `oxfmt` configured with Astro formatting enabled, so that all Astro templates, frontmatter, and markup stay consistently formatted alongside CSS, TypeScript, JSON, and Markdown.
17. As a documentation maintainer reviewing the one-time Astro reformatting diff, I want live preview components and code snippets verified after formatting and `build:docs` passing cleanly, so that formatting never breaks rendered previews or code-example indentation.
18. As a maintainer running continuous integration on Linux after adding native Rust packages on macOS, I want lockfile updates verified to retain cross-platform Linux optional native bindings for `oxlint`, `oxfmt`, and the Rust Astro compiler, so that `npm ci` succeeds reliably on Linux CI runners.
19. As a maintainer keeping generated files, lockfiles, and generated color-palette modules clean and untouched by formatting, I want Oxfmt ignore patterns to explicitly exclude root and nested package lockfiles, generated build outputs, worktrees, review artifacts, scratch folders, and the optional color-palette directory.
20. As a contributor or AI coding agent consulting repository documentation, I want coding standards and verification documentation updated to describe the LightningCSS contract checks, `oxlint`, `oxfmt` (including Astro formatting), and ShellCheck—and why Stylelint and ESLint are intentionally avoided—so that future changes stay aligned with the repository's proportionality principle.

## Implementation Decisions

### Delivery Sequencing (Two Pull Requests)
- **PR 1 (CSS Contract Hardening, Oxlint & ShellCheck)**: Delivers all non-formatting changes in a dedicated git worktree branched from `main`—LightningCSS warning enforcement, `nested-declarations` traversal fix, source-module duplicate-declaration detection, documentation CSS AST hygiene, `oxlint` setup and cleanup of existing hits, opportunistic local plus strict CI ShellCheck, and updated documentation.
- **PR 2 (Isolated Oxfmt Migration with Astro Support)**: Delivers the Prettier-to-Oxfmt swap in a separate worktree and pull request after PR 1 lands, isolating the one-time reformatting diff (especially across the 11 Astro documentation files) from logic and contract changes.

### LightningCSS Warning & AST Contract Hardening
- **Build-pipeline warning gate**: Add and export a warning-assertion helper in the CSS build module that formats warning messages (including line and column locations when present) and throws on any non-empty warnings array. Invoke it on both single-string transforms and file bundling.
- **Contract-analyzer warning gate**: Also assert zero LightningCSS warnings inside the stylesheet analysis function of the stylesheet contract module so standalone **Core**, **Component**, **Layout** recipe, and documentation CSS modules fail immediately on non-throwing warnings (such as unknown pseudo-elements or invalid at-rules).
- **Nested-declarations traversal fix**: Update the stylesheet contract analyzer's rule walker to handle LightningCSS `nested-declarations` nodes in addition to `style` and `keyframes` nodes, capturing both `!important` declarations and duplicate declarations inside `@starting-style`, nested `@media`, and post-nesting declaration blocks.
- **Vendor-prefix-aware duplicate-declaration detection**: Track seen declaration keys per declaration block using a composite of vendor prefix (reading both parsed camelCase vendor-prefix fields and unparsed snake-case vendor-prefix fields in LightningCSS's AST) and property name across both regular and `!important` declarations. Export an explicit duplicate-declaration assertion helper and apply it to **Core** source modules, **Component** source modules, **Layout** recipe sources, and documentation stylesheets—not to compiled distribution bundles where LightningCSS injects browser-target vendor fallbacks.
- **Documentation CSS hygiene**: Add a repository contract test that discovers non-recipe documentation stylesheets and enforces the stylesheet contract assertions for zero `!important`, zero global `@property`, zero hyphen-less custom HTML tag selectors, zero duplicate declarations, and zero LightningCSS warnings, while intentionally allowing unlayered top-level rules so the documentation site can demonstrate unlayered consumer overrides over **Core**. Remove the redundant CSS-file regular-expression branch from the documentation recipe migration test while retaining its Astro HTML markup checks.

### Oxlint Adoption
- **Configuration & scope**: Add `oxlint` as a root development dependency with a root Oxlint configuration enabling Node, browser, and Astro environments (validated against the installed package's JSON schema), setting `correctness` and `suspicious` categories to `error`, and configuring `func-style` to enforce `declaration` (without enabling `allowArrowFunctions`, which would weaken the check). Ignore generated build directories, Astro cache directories, dependency trees, worktrees, visual review output, scratch folders, and Playwright temporary artifacts.
- **Repository gate wiring**: Add a `lint:js` npm script invoking `oxlint --deny-warnings .` and run it inside the canonical `check` gate alongside `typecheck`, `lint:scripts`, `build:css`, `build:docs`, `format:check`, and `test`.
- **Existing-code cleanup & regex retirement**: Clean up existing findings surfaced across the expanded scope—including converting the named function expression inside the rendered form-and-primitive test suite to a function declaration, resolving the block-scoped inner function and trailing semicolon in the layout documentation page, and addressing any surfaced Astro script or type findings. Confirm `oxlint` rejects named arrow functions in both TypeScript modules and Astro frontmatter/script blocks before removing the hand-rolled regular-expression test from the repository contract suite.

### Oxfmt Migration with Astro Support (PR 2)
- **Dependency swap**: Remove Prettier and its configuration and ignore files from the root package; install `oxfmt` and the Rust Astro compiler package (`@astrojs/compiler-rs`) required for Astro formatting as root development dependencies.
- **Formatting configuration**: Configure Oxfmt to preserve existing formatting conventions (80-character print width, 2-space indentation, semicolons enabled, double quotes, ES5 trailing commas), explicitly enable Astro formatting (`astro: true`, validated against the installed Oxfmt configuration schema), and port all ignore rules using explicit glob patterns—including `**/package-lock.json` (so both root and documentation lockfiles stay excluded), generated distribution and Astro directories, the generated 18-hue color-palette source directory, scratch folders, worktrees, review output, and Playwright temporary artifacts.
- **Script updates**: Update `format` and `format:check` root npm scripts to invoke `oxfmt .` and `oxfmt --check .` respectively.
- **Cross-platform lockfile verification**: Confirm after installing native packages on macOS that the root lockfile records Linux `x64-gnu` optional native bindings for `oxlint`, `oxfmt`, and the Rust Astro compiler so Linux CI runs `npm ci` cleanly.

### ShellCheck & Documentation Alignment
- **Local and CI parity**: Update `lint:scripts` to run Bash syntax validation (`bash -n`) plus `shellcheck` whenever `shellcheck` is available on `PATH`, and add an explicit blocking `shellcheck` step on repository shell scripts in the primary Linux CI check workflow (where ShellCheck is preinstalled).
- **Documentation updates**: Update the coding standards and verification guide to reference Oxlint, Oxfmt (including Astro formatting), LightningCSS warning and duplicate-declaration enforcement, documentation CSS hygiene, and CI ShellCheck, and include a concise rationale for keeping LightningCSS contracts instead of Stylelint and Oxc tools instead of ESLint and Prettier. Keep the domain glossary strictly scoped to CSS framework vocabulary and do not add a new ADR because tooling choices remain reversible.

## Testing Decisions

### What Makes a Good Test
- Assert durable external contracts and observable build/lint outcomes rather than internal AST helper implementation details or arbitrary numeric budgets.
- Keep the full repository gate (`check`) 100% sandbox-safe, offline-deterministic, and fast after dependencies are installed.
- Verify negative cases (malformed inputs that *must* fail) for every newly added static check so gates cannot silently pass due to misconfiguration.

### Testing Seams (Zero New Test Frameworks)
1. **Primary Seam — Single Repository Gate (`check`)**:
   - Exercises the entire toolchain end-to-end: TypeScript strict type-checking, `oxlint --deny-warnings .` across TypeScript and Astro scripts, shell script syntax/ShellCheck validation, CSS bundling with warning assertions, Astro documentation build (confirming Oxfmt-formatted Astro templates compile cleanly), `oxfmt --check .` across all supported files including Astro, and the full Node + Playwright/`axe-core` test suite.
2. **Existing Seam — Compile-Time CSS Build & Contract Suites (Node test runner inside `test`)**:
   - Prior art: existing unit and contract suites testing the CSS build pipeline, stylesheet contract analyzer, **Core**, **Components**, **Layout** recipes, and documentation recipes.
   - Add synthetic fixture tests covering:
     - LightningCSS warning assertion helper (empty passes; populated warnings throw with file and location details) and zero warnings across all four compiled entry points.
     - `nested-declarations` traversal catching `!important` and duplicate declarations inside `@starting-style`, nested `@media`, and post-nesting blocks.
     - Duplicate-declaration detection catching duplicate standard and custom properties within a single declaration block (and inside `@keyframes`), while allowing vendor-prefixed + unprefixed pairs (such as `-webkit-backdrop-filter` with `backdrop-filter`) and same-property overrides inside nested child selectors.
   - Run live AST hygiene checks over **Core**, **Components**, **Layout** recipes, and documentation-site stylesheets.
   - Perform a temporary negative verification before deleting the old arrow-function regex test to confirm `oxlint` fails on named arrow functions in both a TypeScript file and an Astro frontmatter/script block.
3. **Existing Seam — Primary Linux CI Check Workflow**:
   - Prior art: existing Linux check workflow running on pull requests and pushes to `main`.
   - Verifies cross-platform lockfile resolution under `npm ci` on Linux (including `oxlint`, `oxfmt`, and Rust Astro compiler bindings), strict `shellcheck` execution across repository shell scripts, and the full `check` gate.

## Out of Scope

- **Gzip or raw bundle-size ceilings**: Deliberately omitted per the repository's invariant-first testing standard; direct contract tests already verify that **Core** never imports the optional 18-hue color palette or **Layout** recipes.
- **Stylelint, ESLint, or Biome adoption**: Explicitly rejected for this repository; LightningCSS contracts cover domain CSS invariants with zero PostCSS ecosystem bloat, and Oxlint + Oxfmt cover JS/TS/Astro linting and formatting with a much smaller footprint.
- **`astro check` template type-checking**: Not included in this effort; can be evaluated separately if documentation pages grow more TypeScript-heavy.
- **New Architecture Decision Record (ADR)**: Tooling choices here are reversible and adequately documented in the coding standards and verification guide.
- **Functional changes to CSS framework output or visual styling**: **Core**, **Components**, **Layouts**, and optional colors compiled CSS output must remain behaviorally and visually identical across both pull requests.

## Further Notes

- **Worktree lockfile refresh after merge**: Once PR 1 and PR 2 merge to `main`, developers using the local worktree creation script should run `npm run setup` on `main` after pulling so cloned worktree dependency directories include `oxlint`, `oxfmt`, and the Rust Astro compiler.
- **Oxfmt Astro preview check**: During PR 2, inspect the formatting diff on documentation preview components and pages containing code examples to ensure inline markup and code-block whitespace render cleanly during the documentation build.
