# Verification Workflow (`no-more-css`)

Two-tier verification for **Core**, **Components**, **Layouts**, and the documentation site.

## 1. Automated, Zero-LLM-Token Checks

- **Full repository gate (`npm run check`)**: Runs `typecheck`, `build:css`, `build:docs`, `format:check`, and `npm test`.
- **Compile-time contracts (`src/*.test.ts`)**: Asserts structural invariants across `core`, `components`, `index`, and `colors` outputs (layer order, zero unlayered rules, zero `!important`, zero `@property`, zero JS runtime) plus docs build integrity.
- **Rendered browser invariants (`tests/rendered/*.test.ts`)**: Loads compiled **Core** CSS against `tests/fixtures/core-kitchen-sink.html` with Playwright + `axe-core` across mobile (`375×812`) and desktop (`1280×800`) viewports and light, dark, and nested `[data-theme]` subtrees.
  - `npm test` runs Chromium for fast local feedback.
  - `npm run test:browsers` runs Chromium, Firefox, and WebKit for Baseline 2024+ parity.

## 2. On-Demand Agent Visual Checks (`npm run inspect:section`)

Capture **targeted section screenshots** by fixture anchor ID using `@playwright/cli`:

```bash
npm run inspect:section -- #forms-sibling [--theme=light|dark] [--viewport=1280x800] [--browser=chromium] [--out=/path/to/out.png]
```

Available fixture anchors: `#landmarks`, `#typography`, `#links-lists`, `#tables`, `#buttons-intents`, `#forms-wrapped`, `#forms-sibling`, `#primitives`, `#utilities`, `#theme-subtrees`.

- Capture specific anchor sections rather than full-page screenshots unless explicitly auditing whole-page framing.
- Save temporary inspection PNGs outside the repo or inside gitignored `.playwright-cli/`.
- Prefer compact ref snapshots over raw DOM inspection; inspect failure summaries instead of full page HTML.
- Watch the script's logged byte size and pixel dimensions (soft budgets: `250 KiB` / `1600px`) to keep visual review payloads bounded.
