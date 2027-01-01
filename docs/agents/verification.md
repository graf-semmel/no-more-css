# Verification Workflow (`no-more-css`)

Three-tier verification for **Core**, **Components**, **Layouts**, and the documentation site.

## 1. Automated, Zero-LLM-Token Checks

- **Full repository gate (`npm run check`)**: Runs `typecheck`, `lint:js` (`oxlint --deny-warnings .`), `lint:css` (`eslint src docs` via CSS-only `@eslint/css` enforcing `css/use-baseline` at Baseline 2024 with automatic `@supports` exemptions, `css/no-invalid-properties`, and `css/no-unmatchable-selectors`), `lint:scripts` (`bash -n` plus `shellcheck` when installed locally), `build:css` (bundles all four entry points and prints minified raw and gzipped sizes per bundle), `build:docs`, `format:check` (`oxfmt --check .`, including Astro templates), and `npm test` completely sandbox-safe.
  - **Primary Linux CI (`.github/workflows/check.yml`)**: Runs a blocking `shellcheck scripts/*.sh .githooks/*` step (using the preinstalled binary on `ubuntu-latest`) alongside `npm run check`.
  - **Local pre-commit hook (`.githooks/pre-commit`)**: Wired by `npm run setup` (`npm run hooks:install`, setting `core.hooksPath .githooks`) to run the fast static subset (`typecheck`, `lint:js`, `lint:css`, `lint:scripts`, `format:check`) before every commit.
- **Compile-time & static contracts (`src/*.test.ts`, `scripts/*.test.ts`)**:
  - Asserts structural invariants across `core`, `components`, `index`, and `colors` outputs (layer order, zero unlayered rules, zero `!important`, zero `@property`, zero JS runtime).
  - Fails on any LightningCSS warning in both `build:css` and contract analysis.
  - Traverses `nested-declarations` (covering `@starting-style`, nested `@media`, and post-nesting blocks), runs vendor-prefix-aware duplicate-declaration checks on source modules, enforces AST hygiene on non-recipe documentation stylesheets (allowing unlayered consumer overrides), and verifies docs build integrity.
  - Enforces a `<= 10 KiB` gzipped ceiling on minified **Core** (`dist/core.min.css`).
  - Verifies the CSS-only `@eslint/css` Baseline 2024 rules and ignore boundaries against synthetic CSS snippets (`src/css-baseline-lint.test.ts`).
  - Covers CLI parsing, diff generation, and smoke behavior for `inspect:section`, `review`, `review:serve`, and `worktree-clean.sh` (`scripts/*.test.ts`).
- **Rendered browser invariants (`tests/rendered/*.test.ts`)**: Loads compiled **Core** CSS against `tests/fixtures/core-kitchen-sink.html` with Playwright + `axe-core` across mobile (`375×812`) and desktop (`1280×800`) viewports and light, dark, and nested `[data-theme]` subtrees via virtual-origin request interception (`http://fixture.local/`). No loopback port is bound, and unexpected external network requests fail loudly.
  - Hard-fails document-wide WCAG AA `axe-core` checks across both desktop and mobile viewports in light and dark themes (`smoke.test.ts`).
  - Verifies keyboard `Tab` `:focus-visible` outlines vs. pointer-click quietness, emulated `forced-colors: active` focus and **Surface modifier** boundaries, and `dir="rtl"` logical-property mirroring with zero horizontal overflow (`a11y-and-rtl.test.ts`).
  - Mounts the full 8 **Semantic intents** × `{solid, .outline, .muted}` matrix programmatically across light, dark, and nested inverted `[data-theme]` subtrees, verifying zero resting `axe-core` violations, visible `:hover` shifts, and WCAG AA (`>= 4.5:1`) contrast on both resting and `:hover` states for all non-disabled intents (`intents-contrast-breakout.test.ts`).
  - Verifies ADR-0002 unlayered consumer CSS overrides without `!important` and optional `no-more-css/colors` bundle composition (`intents-contrast-breakout.test.ts`).
  - `npm test` runs Chromium for fast local feedback.
  - `npm run test:browsers` runs Chromium, Firefox, and WebKit across `tests/rendered/**/*.test.ts` and `scripts/inspect-section.test.ts` for Baseline 2024+ parity.
  - **Cross-browser Linux CI (`.github/workflows/browsers.yml`)**: Runs `npm run test:browsers` across Chromium, Firefox, and WebKit on pull requests and pushes to `main` touching stylesheet sources, scripts, tests, root package manifests, or the workflow itself, plus manual dispatch.
  - **macOS sandbox caveat**: Chromium (`npm run check`, `npm run inspect:section`, `npm run review`) runs fully inside the sandbox. Local macOS WebKit (`PLAYWRIGHT_BROWSERS=...,webkit`) fails bare page launch under macOS Seatbelt (`Target page, context or browser has been closed`) — this is a host sandbox restriction, not a virtual-origin harness bug; full cross-browser parity runs on Linux CI.
  - **Parallel-worktree Playwright upgrades**: Running `npx playwright install` after bumping `playwright` prunes older browser revisions from the shared host cache (`~/Library/Caches/ms-playwright`), which breaks sibling worktrees still pinned to the previous revision. Set a worktree-local `PLAYWRIGHT_BROWSERS_PATH` when upgrading `playwright` in parallel, or merge the upgrade before running browser tests in sibling worktrees.

## 2. On-Demand Agent Visual & ARIA Checks (`npm run inspect:section`)

Inspect a single fixture section directly via Playwright over the shared virtual-origin harness (`http://fixture.local/`), completely sandbox-safe with no loopback port:

```bash
npm run inspect:section -- #forms-sibling [--theme=light|dark] [--viewport=1280x800] [--browser=chromium] [--dir=ltr|rtl] [--forced-colors] [--hover=<selector>] [--focus=<selector>] [--open=<selector>] [--snapshot | --out=<path>]
```

Available fixture anchors: `#landmarks`, `#typography`, `#links-lists`, `#tables`, `#buttons-intents`, `#forms-wrapped`, `#forms-sibling`, `#primitives`, `#utilities`, `#theme-subtrees`, `#footer`. You can also pass `--section=<anchor>` instead of a positional anchor; unknown or malformed flags fail strictly via `node:util` `parseArgs`.

- **Text-first ARIA snapshots (`--snapshot`)**: Prints Playwright's compact YAML accessibility tree (`ariaSnapshot()`) for the target section to stdout without writing a PNG. Run `--snapshot` before taking screenshots when verifying roles, labels, or states.
- **Interactive & accessibility state flags**:
  - `--hover=<selector>`: Hovers the matched element and waits for CSS transitions to settle.
  - `--focus=<selector>`: Focuses the matched element via keyboard navigation so `:focus-visible` activates genuinely.
  - `--open=<selector>`: Opens `<dialog>` (`showModal()`), `[popover]` (`showPopover()`), or `<details>`, waits for entry transitions, and automatically captures the full viewport when opening a Top Layer `<dialog>` or `[popover]` so overlays and backdrops are not clipped.
  - `--forced-colors`: Emulates `forcedColors: "active"`.
  - `--dir=ltr|rtl`: Sets `document.documentElement` text direction before capture or snapshot.
- **Output & token budgets**:
  - Capture specific anchor sections rather than full-page screenshots unless explicitly auditing whole-page framing.
  - Default screenshots write into gitignored `.inspect/` (or pass `--out=<path>`).
  - Watch the logged byte size and pixel dimensions (soft budgets: `250 KiB` / `1600px`) to keep visual review payloads bounded.

## 3. Human & Agent Visual Review (`npm run review` & `npm run review:serve`)

For CSS and visual pull requests, generate an on-the-fly Git-base Before-and-After gallery instead of asking reviewers to parse large stylesheet diffs line by line:

```bash
npm run review -- [--base=<ref>] [--fixture=<path>] [--css=<bundle>] [--open]
```

- Compares the baseline CSS (default: `git merge-base HEAD main`, falling back to `HEAD` on `main`) against the current branch CSS on the current fixture HTML, capturing every top-level landmark (`header[id]`, `main > section[id]`, `footer[id]`, including `#footer`) across desktop and mobile in light and dark themes with CSS animations paused.
- Uses perceptual pixel diffing (`pixelmatch` + `pngjs`, anti-aliasing tolerant and dimension-mismatch safe) to suppress subpixel jitter, write a third highlighted Diff PNG (`*-diff.png`) for every changed capture, and display the `% changed` metric (plus `resized` when dimensions differ).
- Writes plain HTML and PNGs into gitignored `.review/` (overwritten per run), placing changed sections with Before / After / Diff figures at the top, collapsing unchanged sections inside a native `<details>` disclosure block, and linking to the live fixture.
- Prints the exact relative `before`, `after`, and `diff` image paths and change percentages for every changed capture directly to stdout so agents can inspect changed artifacts without parsing HTML.
- Runs sandbox-safe via the shared virtual-origin harness. **Agent habit:** run `npm run review` before handing off visual pull requests and include the review command/URL in the handoff summary.

To browse the gallery and interact with the live current kitchen sink in a browser (including over SSH):

```bash
npm run review:serve -- [--host=127.0.0.1] [--port=4000]
```

- Defaults to `127.0.0.1:4000`. Over SSH, forward the port (`ssh -L 4000:127.0.0.1:4000 <host>`) and open `http://127.0.0.1:4000/` for the `.review/` gallery or `http://127.0.0.1:4000/tests/fixtures/core-kitchen-sink.html` for the live kitchen sink (works even before `npm run review` has generated `.review/`).
