# Verification Workflow (`no-more-css`)

Three-tier verification for **Core**, **Components**, **Layouts**, and the documentation site.

## 1. Automated, Zero-LLM-Token Checks

- **Full repository gate (`npm run check`)**: Runs `typecheck`, `lint:js` (`oxlint --deny-warnings .`), `lint:scripts` (`bash -n` plus `shellcheck` when installed locally), `build:css`, `build:docs`, `format:check` (`oxfmt --check .`, including Astro templates), and `npm test` completely sandbox-safe.
  - **Primary Linux CI (`.github/workflows/check.yml`)**: Runs a blocking `shellcheck scripts/*.sh` step (using the preinstalled binary on `ubuntu-latest`) alongside `npm run check`.
  - **Why LightningCSS contracts + Oxc instead of Stylelint / ESLint / Prettier**: Reusing LightningCSS as the single CSS parser avoids PostCSS/Stylelint bloat; `oxlint` enforces `correctness`, `suspicious`, and `func-style: "declaration"` across TypeScript, JavaScript, and Astro scripts without ESLint plugin overhead; and `oxfmt` (paired with `@astrojs/compiler-rs`) formats TypeScript, CSS, JSON, Markdown, and Astro documentation templates in one fast Rust-native pass.
- **Compile-time contracts (`src/*.test.ts`)**: Asserts structural invariants across `core`, `components`, `index`, and `colors` outputs (layer order, zero unlayered rules, zero `!important`, zero `@property`, zero JS runtime), fails on any LightningCSS warning in both `build:css` and contract analysis, traverses `nested-declarations` (covering `@starting-style`, nested `@media`, and post-nesting blocks), runs vendor-prefix-aware duplicate-declaration checks on source modules, enforces AST hygiene on non-recipe documentation stylesheets (allowing unlayered consumer overrides), and verifies docs build integrity.
- **Rendered browser invariants (`tests/rendered/*.test.ts`)**: Loads compiled **Core** CSS against `tests/fixtures/core-kitchen-sink.html` with Playwright + `axe-core` across mobile (`375×812`) and desktop (`1280×800`) viewports and light, dark, and nested `[data-theme]` subtrees via virtual-origin request interception (`http://fixture.local/`), so no loopback port is bound and unexpected external network requests fail loudly.
  - `npm test` runs Chromium for fast local feedback.
  - `npm run test:browsers` runs Chromium, Firefox, and WebKit for Baseline 2024+ parity.
  - **Cross-browser Linux CI (`.github/workflows/browsers.yml`)**: Runs `npm run test:browsers` across Chromium, Firefox, and WebKit on pull requests and pushes to `main` touching stylesheet sources, tests, root package manifests, or the workflow itself, plus manual dispatch.
  - **macOS sandbox caveat**: Chromium (`npm run check`, `npm run review`) runs fully inside the sandbox. Local macOS WebKit (`PLAYWRIGHT_BROWSERS=...,webkit`) fails bare page launch under macOS Seatbelt (`Target page, context or browser has been closed`) — this is a host sandbox restriction, not a virtual-origin harness bug; full cross-browser parity runs on Linux CI.

## 2. On-Demand Agent Visual Checks (`npm run inspect:section`)

Capture **targeted section screenshots** by fixture anchor ID using `@playwright/cli` (this script retains the loopback fixture server from `tests/rendered/harness.ts` because `@playwright/cli` requires an HTTP URL):

```bash
npm run inspect:section -- #forms-sibling [--theme=light|dark] [--viewport=1280x800] [--browser=chromium] [--out=/path/to/out.png]
```

Available fixture anchors: `#landmarks`, `#typography`, `#links-lists`, `#tables`, `#buttons-intents`, `#forms-wrapped`, `#forms-sibling`, `#primitives`, `#utilities`, `#theme-subtrees`.

- Capture specific anchor sections rather than full-page screenshots unless explicitly auditing whole-page framing.
- Save temporary inspection PNGs outside the repo or inside gitignored `.playwright-cli/`.
- Prefer compact ref snapshots over raw DOM inspection; inspect failure summaries instead of full page HTML.
- Watch the script's logged byte size and pixel dimensions (soft budgets: `250 KiB` / `1600px`) to keep visual review payloads bounded.

## 3. Human Visual Review (`npm run review` & `npm run review:serve`)

For CSS and visual pull requests, generate a Before-and-After gallery instead of asking reviewers to parse large stylesheet diffs line by line:

```bash
npm run review -- [--base=<ref>] [--fixture=<path>] [--css=<bundle>] [--open]
```

- Compares the baseline CSS (default: `git merge-base HEAD main`, falling back to `HEAD` on `main`) against the current branch CSS on the current fixture HTML, capturing every top-level section (`header[id]`, `main > section[id]`, `footer[id]`) across desktop and mobile in light and dark themes with CSS animations paused.
- Writes plain HTML and PNGs into gitignored `.review/` (overwritten per run), placing changed sections side-by-side at the top, collapsing byte-identical sections inside a native `<details>` disclosure block, and linking to the live fixture.
- Runs sandbox-safe via the shared virtual-origin harness. **Agent habit:** run `npm run review` before handing off visual pull requests and include the review command/URL in the handoff summary.

To browse the gallery and interact with the live current kitchen sink in a browser (including over SSH):

```bash
npm run review:serve -- [--host=127.0.0.1] [--port=4173]
```

- Defaults to `127.0.0.1:4173`. Over SSH, forward the port (`ssh -L 4173:127.0.0.1:4173 <host>`) and open `http://127.0.0.1:4173/` for the `.review/` gallery or `http://127.0.0.1:4173/tests/fixtures/core-kitchen-sink.html` for the live kitchen sink (works even before `npm run review` has generated `.review/`).
