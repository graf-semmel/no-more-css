# No More CSS: Core Verification Hardening

Status: ready-for-agent
Labels: ready-for-agent

## Problem Statement

While **Core** has a solid starting verification setup for resting desktop states in Chromium, AI coding agents and maintainers still hit seven concrete blind spots when developing **Core**:

- **Sandbox-breaking, resting-only agent visual inspection**: The single-section visual inspection script still spawns a loopback HTTP fixture server and shells out to an external CLI wrapper six times per capture. This breaks inside sandboxed agent environments, pins Playwright to an alpha override, cannot capture interactive or accessibility states (`:hover`, `:focus-visible`, open overlays, `forced-colors`, `dir="rtl"`), and offers no text-first accessibility snapshot mode to save vision tokens.
- **Noisy, low-signal visual review output**: The Before-and-After review gallery compares PNG buffers by raw byte equality—flagging subpixel anti-aliasing jitter as a change, omitting highlighted pixel-diff images and percentage metrics, skipping the page footer landmark, and printing only aggregate counts to stdout instead of naming the changed image files for agents.
- **Silent accessibility gaps**: The document-wide `axe-core` smoke check only logs violations instead of failing, mobile viewports have zero `axe-core` assertions, and key **Core** accessibility and internationalization guarantees—keyboard `:focus-visible` vs. mouse-click quietness, `@media (forced-colors: active)`, and `dir="rtl"` logical-property alignment—are untested in a browser.
- **Unverified Semantic intent & consumer breakout contracts**: The full combinatorial matrix of 8 **Semantic intents** × `{solid, .outline, .muted}` across light, dark, and nested theme subtrees—especially `:hover` contrast produced by `color-mix()` **Derived override tokens**—is not exhaustively checked. Likewise, ADR-0002's core promise that unlayered consumer CSS beats `@layer` rules without `!important` and that the optional colors bundle composes cleanly with **Core** has no browser verification.
- **Unchecked Baseline 2024+ CSS compliance**: LightningCSS targets downlevel transpilable syntax silently and pass non-transpilable post-2024 features through without warning, while `oxlint` does not lint standalone CSS. Agents can accidentally introduce Baseline 2025/2026 or browser-specific CSS without any local static failure.
- **Zero bundle-size visibility & stale context pointers**: The CSS build runs silently without reporting raw or gzipped bundle sizes or guarding **Core** against accidental bloat, and stale roadmap bullets in the product discovery document contradict the settled **Core** architecture.

## Solution

Harden **Core** verification end-to-end—staying strictly within **Core** scope, preserving a single unified `node --test` runner, keeping on-the-fly Git-base visual diffing (zero committed Golden PNGs), and keeping `npm run check` 100% sandbox-safe:

1. **Sandbox-Safe, Token-Efficient, State-Aware Section Inspector**: Rewrite the section inspection script directly on Playwright and the shared virtual-origin routing seam with strict `node:util` argument parsing and unit tests. Add a native compact YAML ARIA snapshot mode (`--snapshot`) for cheap text-first inspection before screenshots, plus interactive and mode flags (`--hover`, `--focus`, `--open`, `--forced-colors`, `--dir`). Remove the redundant external CLI wrapper, the legacy loopback fixture server, and the Playwright alpha override, moving Playwright to its latest stable release and renaming the default gitignored capture folder to `.inspect/`.
2. **Perceptual Pixel-Diff Review Gallery & Complete Landmarks**: Upgrade the on-the-fly Git-base visual review script with `pixelmatch` and `pngjs` for anti-aliasing tolerance, highlighted Diff images, percentage-changed metrics, and agent-readable stdout listing changed image paths. Give the kitchen-sink footer an anchor ID so every top-level landmark is captured.
3. **Comprehensive Core Rendered & `axe-core` Coverage**: Make document-wide `axe-core` checks strictly fail across both desktop and mobile viewports; add rendered browser invariants for keyboard `:focus-visible` vs. mouse click, `forced-colors`, `dir="rtl"`, the full programmatic 8-intent × 3-surface × 3-theme matrix (including WCAG AA ≥ 4.5:1 contrast on both resting and `:hover` states for non-disabled intents), and ADR-0002 consumer breakout + colors bundle composition. Fix any real **Core** CSS bugs exposed by these checks in the same pass rather than weakening invariants.
4. **Baseline 2024 CSS Linting, Bundle-Size Guardrails & Docs Sync**: Introduce `@eslint/css` strictly scoped to CSS files to enforce Baseline 2024 availability and CSS validity inside the main repository gate (while `oxlint` continues handling JS/TS/Astro and LightningCSS AST contracts continue guarding bundled invariants). Report raw and gzipped bundle sizes in the CSS build CLI output, enforce a generous `<= 10 KiB` gzip ceiling on minified **Core**, and bring all contracts, context pointers, and documentation fully up to date.

## User Stories

1. As an AI coding agent inspecting a **Core** UI change inside a sandboxed environment, I want the section inspection command to render through the virtual-origin harness without binding a loopback port, so that on-demand visual checks succeed on the first run with zero sandbox-bypass prompts.
2. As an AI coding agent optimizing LLM token usage, I want a `--snapshot` flag on the section inspection command that outputs Playwright's native compact YAML ARIA tree for a target section, so that I can verify roles, labels, and interactive states in text before spending vision tokens on a screenshot.
3. As an AI coding agent verifying interactive **Core** styling, I want a `--hover` selector flag on the section inspection command that hovers the target element and waits for CSS transitions to settle before capturing, so that I can visually inspect `color-mix()` hover states and link hover shifts.
4. As an AI coding agent verifying keyboard accessibility, I want a `--focus` selector flag on the section inspection command that triggers genuine keyboard `:focus-visible` focus before capturing, so that I can inspect focus rings without falling back to mouse clicks that suppress `:focus-visible`.
5. As an AI coding agent verifying native Baseline 2024+ overlays and disclosures, I want an `--open` selector flag on the section inspection command that opens a `<dialog>`, `[popover]`, or `<details>` element, waits for entry transitions, and automatically captures the viewport when a Top Layer `<dialog>` or `[popover]` is open, so that overlays and backdrops are never clipped by their parent section box.
6. As an AI coding agent verifying accessibility and internationalization modes visually, I want `--forced-colors` and `--dir=ltr|rtl` flags on the section inspection command, so that I can inspect high-contrast OS mode and right-to-left logical-property rendering on demand.
7. As a maintainer keeping CLI scripts consistent and predictable, I want the section inspection script to parse flags strictly using Node's built-in argument parser, reject unknown or malformed flags clearly, write default captures into a gitignored `.inspect/` directory, and remain covered by automated unit and smoke tests.
8. As a maintainer reducing unnecessary dependency and alpha-pin risk, I want the redundant external Playwright CLI wrapper, the legacy loopback fixture server, and the Playwright alpha override removed so Playwright runs on a stable release with one unified browser-launching path.
9. As an AI coding agent reviewing visual changes after editing **Core** CSS, I want the visual review command to print the exact paths and pixel-change percentages of every changed capture directly to stdout, so that I immediately know which Before/After/Diff PNGs to inspect without parsing HTML.
10. As a human reviewer scanning a **Core** visual pull request, I want the visual review gallery to compare Before and After screenshots with perceptual pixel diffing and anti-aliasing tolerance, render a third highlighted Diff image alongside Before and After for changed captures, and display the percentage of changed pixels so real visual shifts stand out immediately while subpixel noise stays quiet.
11. As a human reviewer inspecting full-page **Core** landmark framing, I want the kitchen-sink footer landmark to carry a stable anchor ID so the visual review generator captures header, every main section, and footer consistently across desktop, mobile, light, and dark modes.
12. As a developer maintaining a pure-CSS repo with parallel agent worktrees across macOS and Linux CI, I want visual review to remain on-the-fly Git-base diffing with zero committed Golden PNGs, so that cross-OS font differences and binary merge conflicts never break development.
13. As a maintainer relying on accessibility guarantees, I want the document-wide `axe-core` smoke test to fail hard on any WCAG AA violation across both desktop and mobile viewports in light and dark modes, so that regressions in typography, tables, utilities, or mobile framing never pass silently as console logs.
14. As a keyboard-first user of **Core**, I want automated rendered tests confirming that pressing `Tab` produces a visible `:focus-visible` ring on interactive elements while mouse clicks keep focus visually quiet, so that keyboard navigation remains unmistakable without cluttering pointer interactions.
15. As a user relying on OS high-contrast mode, I want automated rendered tests under emulated `forced-colors: active` confirming that focus rings and **Surface modifier** boundaries remain visible, so that high-contrast rules in **Core** do not silently break.
16. As a user of right-to-left languages, I want automated rendered tests under `dir="rtl"` confirming that logical properties (such as inline-start borders on content asides, horizontal navigation flow, and inline control groups) mirror accurately with zero horizontal overflow, so that **Core** works naturally in RTL documents.
17. As a developer combining **Core** **Semantic intents** and **Surface modifiers**, I want an exhaustive programmatic browser test sweeping all 8 **Semantic intents** across solid, `.outline`, and `.muted` surfaces in light mode, dark mode, and nested inverted `[data-theme]` subtrees, so that every combination is verified without bloating the static kitchen-sink fixture or its visual budgets.
18. As a developer relying on accessible hover states from **Derived override tokens**, I want automated WCAG 2.1 contrast assertions (≥ 4.5:1) and visible hover color-shift checks on both resting and `:hover` states for all non-disabled **Semantic intent** × **Surface modifier** combinations across light and dark themes, so that `color-mix()` hover derivations never silently produce unreadable text.
19. As a consumer adopting **Core** for its breakout ergonomics (ADR-0002), I want automated browser tests verifying that unlayered consumer CSS overrides `@layer` base, theme, and utility rules without `!important`, and that importing the optional colors entry point alongside **Core** resolves palette tokens cleanly without breaking cascade order.
20. As a maintainer enforcing **Core** quality honestly, I want any genuine **Core** CSS contrast, layout, or accessibility bug uncovered by the new invariants to be fixed directly in **Core** stylesheets during this pass rather than relaxing or skipping assertions.
21. As a framework author promising Baseline 2024+ native CSS, I want an automated CSS-only lint step powered by `@eslint/css` enforcing `css/use-baseline` for Baseline 2024 (while respecting `@supports` progressive enhancement) alongside CSS property and selector validity checks wired into the repository check gate, so that agents cannot introduce Chrome-only or post-2024 CSS past LightningCSS.
22. As a maintainer guarding **Core** footprint against accidental bloat or palette leakage, I want the CSS build CLI to print concise raw and gzipped sizes per bundle and the contract suite to enforce a generous `<= 10 KiB` gzip ceiling on minified **Core**, so that size regressions are visible immediately.
23. As an AI coding agent or contributor onboarding to this repository, I want all contracts, context pointers, ignore configs, coding standards, architecture catalog entries, verification docs, and discovery docs synced to reflect the updated tooling and **Core** architecture, so that no stale guidance misleads future sessions.

## Implementation Decisions

### 1. Sandbox-Safe, Token-Efficient, State-Aware Section Inspector
- **Direct Playwright on virtual origin**: Replace the external CLI wrapper and loopback HTTP fixture server inside the section inspection script with direct Playwright browser control routed through the shared virtual-origin interceptor. Retain the existing soft payload (`250 KiB`) and dimension (`1600px`) budget warnings and single-line summary output contract so agent vision token consumption remains bounded.
- **Strict CLI argument parsing**: Migrate flag parsing to Node's built-in `parseArgs` with `strict: true` (matching repository coding standards). Preserve `--section` (plus positional `#anchor`), `--theme=light|dark`, `--viewport=WxH`, `--browser=chromium|firefox|webkit`, and `--out=<path>`.
- **Text-first ARIA snapshot mode**: Add `--snapshot` to print Playwright's native compact YAML accessibility snapshot (`ariaSnapshot()`) for the target section (after applying requested theme, direction, or interactive state) without writing or loading a PNG, giving agents a low-token structural check before visual inspection.
- **Interactive state & accessibility mode flags**:
  - `--hover=<selector>`: hovers the matched element and waits for CSS transitions to settle before capture or snapshot.
  - `--focus=<selector>`: brings focus to the matched element via keyboard navigation so `:focus-visible` activates genuinely rather than mouse focus.
  - `--open=<selector>`: opens `<dialog>` via `showModal()`, `[popover]` via `showPopover()`, or `<details>` via its open state, waits for entry transitions, and automatically captures the full viewport when opening a Top Layer `<dialog>` or `[popover]` so overlays and backdrops are not clipped to the section box.
  - `--forced-colors`: emulates `forcedColors: "active"`.
  - `--dir=ltr|rtl`: sets document writing direction before capture or snapshot.
- **Dependency & workspace cleanup**: Remove the standalone external Playwright CLI devDependency, remove the unused loopback fixture server helper from the rendered harness, drop the `playwright-core` alpha override, and move `playwright` to its latest stable release. Rename the default gitignored output directory from `.playwright-cli/` to `.inspect/` across git ignore rules, formatter/linter ignores, and verification docs.

### 2. Perceptual Pixel-Diff Visual Review & Complete Landmarks
- **Keep on-the-fly Git-base diffing**: Retain git-base source extraction and LightningCSS compilation against the live current fixture with zero committed Golden PNGs.
- **Perceptual diff engine**: Add `pixelmatch` and `pngjs` (pure JS, zero native binaries) as devDependencies and replace raw PNG buffer equality in the visual review generator with perceptual pixel comparison configured with anti-aliasing tolerance. Handle dimension mismatches safely (for example, padding canvases to the shared max bounding box or flagging size change cleanly without throwing).
- **Before / After / Diff gallery & agent stdout**: For captures with visual changes, write a third highlighted Diff PNG into the review output directory, display it alongside Before and After with a `% changed` indicator in the HTML gallery, and print the exact changed image paths and percentages directly to stdout so agents can inspect changed artifacts without reading the gallery HTML. Keep unchanged sections collapsed inside `<details>`.
- **Complete landmark coverage**: Add a stable anchor ID (`id="footer"`) to the kitchen-sink footer so the review generator's landmark discovery selector captures header, every main section, and footer.

### 3. Core Rendered & `axe-core` Coverage Hardening (Unified `node --test` Runner)
- **Keep unified test runner**: Keep all rendered browser tests on `node --test` (no migration to `playwright/test`) so the repository maintains one fast, unified test command.
- **Strict full-document & mobile `axe-core`**: Upgrade the rendered smoke suite so document-wide WCAG AA `axe-core` checks strictly assert zero violations across both desktop and mobile viewports in light and dark modes (removing the non-failing console-log path).
- **Accessibility & internationalization invariants**: Add rendered browser checks verifying:
  - Keyboard `Tab` navigation produces a visible `:focus-visible` outline on interactive controls, whereas pointer clicking leaves focus outline suppressed.
  - Under emulated `forced-colors: active`, `:focus-visible` and `.outline` / `.muted` **Surface modifiers** retain visible high-contrast boundaries.
  - Under `dir="rtl"`, logical-property styling (such as content aside start borders, horizontal header nav direction, and inline `[role="group"]` control radii/ordering) mirrors cleanly with zero horizontal overflow across viewports.
- **Programmatic Semantic intent × Surface modifier matrix**: Keep the static kitchen-sink fixture compact and mount the full 8 **Semantic intents** × `{solid, .outline, .muted}` matrix programmatically inside the rendered test across light mode, dark mode, and nested inverted `[data-theme]` subtrees. Verify:
  - Zero resting `axe-core` violations on the mounted matrix.
  - Visible hover color shift on interactive buttons across all non-disabled intent/surface/theme combinations.
  - Programmatic WCAG 2.1 contrast ratio ≥ 4.5:1 on both resting and `:hover` states (reusing the canvas RGB resolver) for all non-disabled combinations.
- **Consumer breakout & optional colors composition (ADR-0002)**: Verify in a real browser that unlayered consumer rules override `@layer` base, theme, and utility rules without `!important`, and that loading the optional colors bundle alongside **Core** resolves palette tokens cleanly without disturbing cascade layers.
- **In-pass Core CSS fixes**: If any newly enforced invariant uncovers a genuine contrast, RTL, focus, or mobile accessibility defect in **Core**, fix the **Core** stylesheet in the same pass rather than weakening assertions.

### 4. Baseline 2024 CSS Linting, Bundle-Size Guardrails & Docs Sync
- **CSS-only `@eslint/css` gate**: Add `eslint` and `@eslint/css` as devDependencies with a minimal flat config scoped exclusively to CSS files, enforcing `css/use-baseline` at Baseline `2024` (with automatic `@supports` exemptions), `css/no-invalid-properties`, and `css/no-unmatchable-selectors`. Expose a `lint:css` script and wire it into the main `check` gate while keeping `oxlint` for JS/TS/Astro and LightningCSS AST contracts for bundled framework invariants.
- **Bundle-size visibility & Core budget**: Compute raw and gzipped byte sizes via Node's built-in `zlib` in the CSS build CLI and print a concise per-bundle summary when executed directly. Add a contract assertion enforcing a generous `<= 10 KiB` gzip sanity ceiling on minified **Core** (`core.min.css`).
- **Full contracts, context & documentation sync**: Update the coding standards document (explicitly documenting the `oxlint` JS/TS/Astro vs. `@eslint/css` CSS Baseline vs. LightningCSS AST contract split), the verification guide (updated `inspect:section` flags, `.inspect/` directory, `--snapshot`, `review` Diff output, `lint:css`, and bundle-size visibility), the architecture catalog (removing stale external CLI wrapper references), the product discovery roadmap section (removing superseded `65ch`, decorative `mask-image` icon, and legacy Layer 2 `Switch`/`Navbar` wording), ignore files, and root agent pointers if affected. Leave `GLOSSARY.md` untouched and create no new ADR because every change is easily reversible and uses existing canonical terminology.

## Testing Decisions

### What Makes a Good Test
- Assert durable, external behavioral and architectural invariants—never exact pixel coordinates, hardcoded OKLCH/rem aesthetic locks, or internal helper choreography.
- Keep the full repository check gate 100% sandbox-safe with zero loopback port binding and zero external network calls.
- Never weaken or skip an invariant when it catches a real **Core** CSS defect; fix the stylesheet instead.

### Testing Seams (3 Existing / Gate Seams, Zero New Test Frameworks)
1. **Existing Seam — Rendered Playwright + `axe-core` Suite (virtual-origin `node --test`, plus cross-browser Linux CI)**:
   - Prior art: existing rendered suites testing framing, navigation, tokens, forms, primitives, utilities, and virtual-origin isolation.
   - Modules tested: compiled **Core** stylesheet, compiled **Colors** stylesheet (composition), kitchen-sink fixture, and rendered browser harness.
   - Coverage: hard-failing full-document desktop + mobile `axe-core`; keyboard `:focus-visible` vs. mouse click; `forced-colors: active`; `dir="rtl"`; programmatic 8-intent × 3-surface × 3-theme resting + `:hover` WCAG AA contrast and hover shift; unlayered consumer breakout and colors composition.
2. **Existing Seam — Script & Build Contract Suite (`node --test` inside `check`)**:
   - Prior art: existing review script tests, review server tests, worktree cleanup tests, CSS build tests, and stylesheet contract tests.
   - Modules tested: section inspection script, visual review generator, CSS build module, and package/stylesheet contracts.
   - Coverage: strict `parseArgs` validation and error handling for `inspect:section`, default `.inspect/` pathing, budget warning output, and sandbox-safe Chromium smoke tests verifying `--snapshot` YAML output and interactive/Top-Layer state captures via virtual origin; `pixelmatch` + `pngjs` diffing, dimension-mismatch safety, Diff gallery HTML rendering, and changed-path stdout output for `review`; raw + gzip size reporting and `<= 10 KiB` gzip ceiling for `core.min.css`.
3. **Existing Gate Seam — CSS-Only Baseline Lint (`lint:css` wired into `check`)**:
   - Modules tested: repository CSS sources via `lint:css` plus a focused contract test feeding synthetic valid (`@supports`-guarded) and invalid/post-2024 CSS snippets through the ESLint CSS config to prove the Baseline 2024 rule actively enforces its boundary.

## Out of Scope

- Layer 2 (**Components**) rendered fixtures, browser tests, `axe-core` audits, or visual review fixtures (Card, Alert, Badge, Drawer, Tabs).
- Layer 3 (**Layouts**) rendered fixtures, browser collapse/subgrid/container-query tests, or visual captures.
- Layer 4 (**Teaching layer** / Astro documentation site) rendered Playwright smoke checks or link/preview audits.
- Moving `--_*` private variable enforcement across all Layer 2 component modules (parked for the Components verification pass).
- Migrating `tests/rendered/` from `node --test` to `playwright/test`, Vitest Browser Mode, or Storybook.
- Committed Golden PNG snapshot testing or cloud visual-review SaaS integrations (such as Argos or Chromatic).
- Creating new ADRs or modifying `GLOSSARY.md`.

## Further Notes

- Research backing the tooling trade-offs (`@playwright/cli` vs. direct Playwright + `ariaSnapshot()`, `pixelmatch` + `pngjs` vs. Golden PNGs, `@eslint/css` vs. LightningCSS/Stylelint, `node --test` vs. `playwright/test`) is captured in `.scratch/core-verification-hardening/research-agent-ui-verification-tools.md`.
- Note on Playwright version bump: moving `playwright` from its alpha override to latest stable may require running `npx playwright install chromium` once locally if the browser revision changes; Linux CI already installs browsers cleanly on every run.
- Implement in isolated git worktrees branched from `main` (never directly on `main`), keeping `npm run check` strictly green on every ticket and pull request.
