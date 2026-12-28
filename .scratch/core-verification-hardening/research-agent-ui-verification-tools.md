# Research: AI-Agent UI & CSS Verification Tooling (2025–2026)

*Target repository:* `no-more-css` (zero-JS, native Baseline 2024+ CSS framework bundled via LightningCSS; lean tooling; agents run in a sandbox with no outbound network and no loopback port binding during tests).
*Date:* December 2026
*Primary-source note:* Findings below are verified against official repositories, official documentation, and the locally installed `playwright` (`1.67.0-alpha-2026-12-17`) and `@playwright/cli` (`0.1.27`) packages in `node_modules/`.

---

## Executive Summary & Key Surprises

1. **You already have `playwright cli`, `playwright mcp`, and `playwright/test` installed with zero extra packages.** Running `npx --no-install playwright --help` in this repo confirms `playwright` `1.67.x` ships `cli`, `mcp`, `test`, `show-report`, and `init-skills` natively (added from Playwright 1.59+). The separate `@playwright/cli` devDependency is a 156-line thin wrapper around `playwright-core/lib/tools/cli-client/program` plus bundled `SKILL.md` files.
2. **`scripts/inspect-section.ts` currently gets the worst of both worlds.** It binds a loopback TCP server (`startFixtureServer()` on `127.0.0.1:0` — breaking sandbox safety) and spawns `@playwright/cli` six times just to capture one static PNG, while using none of `playwright cli`'s interactive or ARIA-snapshot capabilities. Moreover, every daemon-based agent browser CLI (`@playwright/cli`, `vercel-labs/agent-browser`, `chrome-devtools-mcp` CLI) communicates over a **Unix domain socket** (`bind()`), which strict agent sandboxes can also restrict.
3. **Vitest Browser Mode and Storybook are poor fits under sandbox constraints.** Vitest Browser Mode requires binding an internal Vite HTTP/WebSocket server port (default `23315`), and Storybook (`@storybook/html-vite`) adds Vite, JS story wrappers, and a dev server for a zero-JS library that already maintains an Astro docs site and static HTML kitchen-sink fixture.
4. **Lost Pixel is dead.** `lost-pixel/lost-pixel` was archived and its cloud platform shut down in April 2026 after the team joined Figma.
5. **LightningCSS `targets` is *not* a Baseline 2024 linter.** Setting `BASELINE_2024_TARGETS` downlevels transpilable post-2024 CSS silently and passes non-transpilable post-2024 features through unless the parser rejects them. Meanwhile, `oxlint` still has no native `.css` linting in 2026. The official **`@eslint/css`** plugin's `css/use-baseline` rule (backed by W3C WebDX `web-features`) directly supports `{ available: 2024 }` and respects `@supports` blocks—making it the single highest-value off-the-shelf gap filler.
6. **`scripts/review.ts` (git-base virtual-origin diffing without committed goldens) is genuinely novel and justified—not wheel reinvention.** Almost all off-the-shelf visual regression tools assume either committed golden PNGs (Playwright `toHaveScreenshot`, BackstopJS, Vitest) or a hosted SaaS (Argos, Chromatic). Plugging a lightweight pixel-diff library (`pixelmatch` + `pngjs` or `odiff-bin`) into `scripts/review.ts` closes the main ergonomic gap (pixel-diff highlighting + anti-aliasing tolerance) without adding SaaS or golden-PNG git churn.

---

## 1. Agent-First Browser & UI Inspection Tools

### 1.1 Landscape Comparison

| Tool | Primary Source | Architecture & IPC | Token-Optimization Strategy | Multi-Engine | Offline / Virtual-Origin / `file://` | Sandbox Safety (No TCP / Strict Unix Socket) |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Playwright CLI** (`npx playwright cli` / `@playwright/cli`) | [microsoft/playwright-cli](https://github.com/microsoft/playwright-cli), [Playwright CLI docs](https://playwright.dev), local `node_modules/@playwright/cli/README.md` | Persistent background Node daemon over **Unix domain socket** (`net.createConnection(socketPath)`) | Writes ARIA YAML trees with short refs (`e1`, `e2`) to `.playwright-cli/*.yml`; prints incremental `Snapshot changes since r1` diffs; supports `--depth=N`, `--boxes` (`[box=x,y,w,h]`), `find`, element screenshots (`png`/`jpeg`/`webp`) | Chromium, Firefox, WebKit | `file://` gated behind `allowUnrestrictedFileAccess: true` / `PLAYWRIGHT_MCP_ALLOW_UNRESTRICTED_FILE_ACCESS=1`; `route --body-file` for static mocks; **`browser.initPage`** TS hook can install full `context.route()` virtual origin! | **Partial**: no TCP port needed, *but* daemon calls `bind()` on a Unix domain socket (can be blocked by sandboxes that only allow socket `connect`). |
| **Playwright MCP** (`npx playwright mcp` / `@playwright/mcp`) | [microsoft/playwright-mcp](https://github.com/microsoft/playwright-mcp) | MCP server over stdio/SSE driving Playwright | Streams tool schemas + structured ARIA trees inline into LLM context on every turn (~4× higher token use than CLI on coding-agent tasks per Microsoft's positioning) | Chromium, Firefox, WebKit | Same Playwright config (`allowUnrestrictedFileAccess`, `initPage`) | **High** over stdio (no TCP listener, no separate Unix socket daemon), *but* high token overhead. |
| **Vercel `agent-browser`** | [vercel-labs/agent-browser](https://github.com/vercel-labs/agent-browser), [agent-browser.dev](https://agent-browser.dev) | Native **Rust** CLI + Tokio background daemon over **Unix domain socket** (`AGENT_BROWSER_SOCKET_DIR`) talking CDP/BiDi | Compact accessibility snapshot with `@e1` refs (`-i` interactive-only, `-c` compact), `--annotate` numbered screenshot overlays, `diff snapshot` and `diff screenshot` built in | Chromium default (CDP); BiDi/other engines secondary | Supports `file://` URLs directly (`open file:///...`) and `network route` mocking | **Partial**: fast native Rust binary, *but* spawns a Unix-socket daemon (`bind()` friction reported in strict sandboxes). Adds another non-Playwright binary + browser stack. |
| **Chrome DevTools MCP** (`chrome-devtools-mcp` & `chrome-devtools` CLI) | [ChromeDevTools/chrome-devtools-mcp](https://github.com/ChromeDevTools/chrome-devtools-mcp), [Chrome for Developers](https://developer.chrome.com) | MCP server (stdio) + optional `chrome-devtools` CLI daemon over Unix domain socket; connects to Chrome via `--remote-debugging-port`, `--autoConnect`, or `--remote-debugging-pipe` | Strongest for live DevTools introspection (computed CSS, console, network payloads, performance traces, Lighthouse); heavier token footprint in MCP mode | **Chromium/Chrome only** | Can open `file://`, no native Playwright virtual-origin router | **Partial**: MCP over stdio + pipe avoids TCP ports, but Chromium-only and no built-in virtual-origin interceptor. |
| **Direct Playwright Node API script** | [playwright.dev/docs/api/class-playwright](https://playwright.dev/docs/api/class-playwright) | In-process Node script launching browser over stdio pipe (zero daemon, zero sockets/ports) | Custom-tailored: emit exact element PNG/WebP, byte/dimension budget warnings, `page.locator(...).ariaSnapshot()`, computed styles, and bounding boxes in one shot | Chromium, Firefox, WebKit | **First-class**: reuses `installVirtualOriginRoutes()` (`context.route("**/*")`) from `tests/rendered/harness.ts` | **100% sandbox-safe** (already proven in `npm run check` and `npm run review` in this repo). |

### 1.2 What `@playwright/cli` / `agent-browser` Do That a Custom One-Shot Script Does Not

- **Persistent multi-step exploratory sessions:** An agent can `open`, inspect a compact ARIA snapshot (`e1..eN`), `hover e12`, `click e15`, open a `<dialog>` or `popover`, check `console` / `requests`, and take a targeted `screenshot e15` across multiple LLM turns without re-launching a browser or writing a throwaway script.
- **Incremental YAML accessibility diffs & bounding boxes:** `@playwright/cli` (`npx playwright cli`) returns `Snapshot changes since r1` (`-`/`+` unified diff of the ARIA tree) and `snapshot --boxes` (viewport-relative `[box=x,y,width,height]` per accessible node), letting an agent inspect layout geometry and semantic state in pure text before ever spending multimodal vision tokens on a PNG.
- **Visual design feedback & annotations:** `agent-browser screenshot --annotate` overlays `@eN` labels onto screenshots; `playwright cli` supports `highlight <ref>` and `show --annotate` for human-in-the-loop review.

### 1.3 Critical Findings Specific to `no-more-css`

1. **Redundant dependency:** `playwright` `1.67.0-alpha-2026-12-17` already provides `npx playwright cli` (and `npx playwright init-skills`). Unless you specifically want `@playwright/cli`'s standalone npm binary name, you do not need `@playwright/cli` as an extra `devDependency`.
2. **If you use `playwright cli` for ad-hoc exploration offline:** You do **not** need a loopback server—either set `PLAYWRIGHT_MCP_ALLOW_UNRESTRICTED_FILE_ACCESS=1` for `file://` URLs (note: relative CSS/asset paths in `core-kitchen-sink.html` use root-relative `/dist/core.min.css`, which breaks on `file://`), **or** configure `.playwright/cli.config.json` with `browser.initPage` pointing to a tiny script that calls `installVirtualOriginRoutes(page.context())` so `npx playwright cli open http://fixture.local/tests/fixtures/core-kitchen-sink.html` works completely offline!
3. **Why `scripts/inspect-section.ts` should NOT wrap `@playwright/cli`:** `inspect-section.ts` is a deterministic, single-command capture utility (`#section` + `--theme` + `--viewport` -> cropped image). Wrapping `@playwright/cli` forces `startFixtureServer()` (loopback TCP port) + daemon socket startup + 6 subprocess spawns for a task that direct Playwright Node API executes in a single sandbox-safe process with `VIRTUAL_ORIGIN` and full interactive-state hooks (`--hover`, `--focus`, `--forced-colors`, `--reduced-motion`, `--aria-snapshot`).

---

## 2. Test Runner & Visual / Accessibility Testing Ecosystems

### 2.1 `@playwright/test` (`playwright/test`) vs. `node --test` + Raw `playwright`

Primary sources: [Playwright Test Snapshots](https://playwright.dev/docs/test-snapshots), [Playwright ARIA Snapshots](https://playwright.dev/docs/aria-snapshots), [Playwright HTML Reporter](https://playwright.dev/docs/test-reporters#html-reporter), [Playwright Emulation (`forcedColors`)](https://playwright.dev/docs/emulation), local `node_modules/playwright/package.json`.

- **Zero extra dependencies:** `node_modules/playwright/package.json` already exports `"./test"` (`import { test, expect } from "playwright/test"`) and `npx playwright test` is already present in this workspace.
- **Sandbox compatibility:** `@playwright/test` does **not** bind a TCP port during test execution if `webServer` is omitted and the HTML reporter is configured with `reporter: [['html', { open: 'never' }]]` (or `PLAYWRIGHT_HTML_OPEN=never`). Custom fixtures (`test.extend(...)`) can install `installVirtualOriginRoutes(context)` automatically on every test.
- **What `@playwright/test` gives you out of the box:**
  - **`projects` matrix:** Declarative cross-product of `chromium`/`firefox`/`webkit`, viewports (`mobile`/`desktop`), `colorScheme: 'light'|'dark'`, `forcedColors: 'active'`, and `reducedMotion: 'reduce'` without manual `for` loops or custom `formatFailure(...)` strings.
  - **`expect(locator).toMatchAriaSnapshot()`:** Semantic YAML accessibility tree assertions that are immune to cross-OS font rendering differences—ideal for verifying native HTML5/ARIA components (`<dialog>`, `<details>`, `popover`, form labels, landmarks).
  - **`expect(locator).toHaveScreenshot()`:** Uses `pixelmatch` internally with `animations: 'disabled'` by default, `threshold`, `maxDiffPixels`, and `maxDiffPixelRatio`.
  - **Built-in HTML Reporter:** Static `playwright-report/` output featuring an interactive **Side-by-Side**, **Slider**, and **Pixel Diff** viewer on visual failures, plus trace viewer bundles (`trace: 'on-first-retry'`).
- **Where `@playwright/test` creates friction for `no-more-css`:**
  - **Two test runners:** `npm test` currently runs unit/contract/script/rendered tests in one `node --test` command. Adopting `playwright/test` splits tests into `node --test` (unit/contract) + `npx playwright test` (rendered), adding a `playwright.config.ts`.
  - **Committed golden PNG trap:** `toHaveScreenshot()` compares against committed baseline PNGs on disk, which diverge between macOS and Linux font rasterizers (requiring Docker or Linux-CI-only golden updates). `no-more-css` deliberately avoided committed golden PNGs in favor of on-the-fly git-base comparison (`scripts/review.ts`).
  - **Browser-reuse overhead:** `tests/rendered/harness.ts` shares one `Browser` instance per file across subtests with lightweight contexts; Playwright Test spawns worker processes per file (fast when parallelized across cores, slightly heavier for small local runs).

### 2.2 Vitest Browser Mode (`vitest/browser`)

Primary sources: [Vitest Browser Mode Guide](https://vitest.dev/guide/browser/), [Vitest Visual Regression (`toMatchScreenshot`)](https://vitest.dev/guide/browser/visual-regression-testing), [Vitest Browser Config (`browser.api`)](https://vitest.dev/guide/browser/config).

- **Capabilities:** Runs Vitest tests inside real browsers (via Playwright provider) with native `expect(locator).toMatchScreenshot()` powered by `pixelmatch`, updating baselines via `vitest run --update`.
- **Disqualifiers for `no-more-css`:**
  1. **Requires binding a local HTTP/WebSocket server port** (Vite internal server, default port `23315`) to serve tests into the browser orchestrator iframe—directly violating the no-loopback-port sandbox requirement.
  2. **Heavy toolchain addition:** Pulls in Vite + Vitest + `@vitest/browser` for a zero-JS, zero-Vite root package.
  3. **Same committed-golden PNG problem** across macOS vs. Linux CI.

### 2.3 Storybook (`@storybook/html-vite`, `@storybook/addon-a11y`, `@storybook/addon-vitest`, Chromatic)

Primary sources: [Storybook for HTML & Vite](https://storybook.js.org/docs/get-started/frameworks/html-vite), [Storybook Vitest Addon](https://storybook.js.org/docs/writing-tests/integrations/vitest-addon), [Storybook Accessibility Tests](https://storybook.js.org/docs/writing-tests/accessibility-testing).

- **Capabilities:** Supports pure HTML via JS functions returning HTML strings/DOM nodes, runs `axe-core` via `@storybook/addon-a11y`, executes stories as Playwright tests via `@storybook/addon-vitest`, and integrates with Chromatic (commercial SaaS) for cloud visual diffs.
- **Verdict for `no-more-css`: Clear overkill.**
  - Requires Vite + Storybook + Vitest + dozens of transitive packages and a local HTTP server port.
  - Forces maintaining JS story wrappers duplicating markup that already lives cleanly in `tests/fixtures/core-kitchen-sink.html` and the Astro `docs/` site.
  - Visual diffing still depends on Chromatic (paid/external SaaS) or committed goldens.

### 2.4 Dedicated Open-Source Visual Regression & Pixel-Diff Tools

| Tool | Primary Source | Maintenance Status (2026) | Model | Fit for `no-more-css` |
| :--- | :--- | :--- | :--- | :--- |
| **BackstopJS** | [garris/BackstopJS](https://github.com/garris/BackstopJS) | Maintained (slow cadence, dependency cleanups) | Config-driven Playwright/Puppeteer captures vs. committed reference PNGs; static HTML report with scrubber | **Poor fit**: expects committed reference bitmaps and HTTP/Docker URLs; cannot natively compare `git merge-base` CSS injected into the *same* live HTML fixture via virtual origin. |
| **Lost Pixel** | [lost-pixel/lost-pixel](https://github.com/lost-pixel/lost-pixel) | **Archived / shut down (April 2026)** after team joined Figma | Former OSS CLI + hosted review platform | **Do not adopt.** |
| **Argos** | [argos-ci/argos](https://github.com/argos-ci/argos), [@argos-ci/playwright](https://www.npmjs.com/package/@argos-ci/playwright) | Actively maintained (MIT open-source core + hosted cloud) | Uploads Playwright screenshots (and ARIA snapshots) from CI to Argos PR review dashboard (free for OSS) | **Optional future CI add-on only**: great for GitHub PR visual approval if public CI uploads are wanted, but cannot replace offline/local sandbox review (`scripts/review.ts`). |
| **`pixelmatch` + `pngjs`** | [mapbox/pixelmatch](https://github.com/mapbox/pixelmatch), [pngjs](https://github.com/lukeapage/pngjs) | Stable, tiny, zero-binary pure JS | ~150-line YIQ perceptual pixel-diff function with anti-aliasing detection (`includeAA`) | **Excellent fit** for `scripts/review.ts`: zero native binaries (100% portable macOS/Linux/sandbox), emits diff PNG + exact mismatched pixel count/percentage so `review.ts` stops relying on brittle `Buffer.equals()` alone. |
| **`odiff` (`odiff-bin`)** | [dmtrKovalenko/odiff](https://github.com/dmtrKovalenko/odiff) | Actively maintained (SIMD-accelerated native binary) | Reads PNG/JPEG/WebP directly without `pngjs`, ignores anti-aliasing, outputs diff image only on mismatch | **Strong alternative** to `pixelmatch`+`pngjs`: much faster on large screenshots and handles PNG decoding directly, though ships platform-specific prebuilt native binaries. |

> **Subtle detail verified locally:** `playwright-core` already bundles `pngjs` internally (`lib/utilsBundle`), though relying on internal `playwright-core` paths is unsupported; adding `pixelmatch` + `pngjs` (two tiny MIT packages) or `odiff-bin` as explicit devDependencies is cleaner and future-proof.

---

## 3. CSS-Specific Static & Baseline Verification Tools

### 3.1 LightningCSS `targets` vs. `@eslint/css` vs. Stylelint vs. `oxlint`

Primary sources: [LightningCSS Transpilation / Targets](https://lightningcss.dev/transpilation.html), [parcel-bundler/lightningcss](https://github.com/parcel-bundler/lightningcss), [@eslint/css](https://github.com/eslint/css), [ESLint CSS `use-baseline` rule](https://github.com/eslint/css/blob/main/docs/rules/use-baseline.md), [web.dev Baseline ESLint guide](https://web.dev/articles/baseline-in-eslint), [Oxlint docs](https://oxc.rs/docs/guide/usage/linter.html), [Stylelint](https://stylelint.io), [stylelint-plugin-use-baseline](https://www.npmjs.com/package/stylelint-plugin-use-baseline).

| Tool | Enforces Baseline 2024? | Catches Invalid CSS / Unknown Props? | Enforces Custom Framework Invariants (`@layer` exact order, no `@property`, no hyphenless tags, zero JS exports)? | Dependency & Maintenance Weight |
| :--- | :--- | :--- | :--- | :--- |
| **LightningCSS (`src/build-css.ts` + `src/stylesheet-contract.ts`)** | **No.** `targets: BASELINE_2024_TARGETS` silently downlevels transpilable post-2024 features and passes non-transpilable post-2024 features (e.g., CSS Anchor Positioning, `field-sizing`, `interpolate-size`) through without failing. | Partial (strict parse with `errorRecovery: false` + `warnings`, though parser knowledge lags/differs from `web-features`). | **Yes — 100%** (runs directly on the real bundled `dist/*.css` AST!). | Already installed (zero added deps). |
| **`@eslint/css` (Official ESLint CSS plugin)** | **Yes — first-class!** `css/use-baseline: ["error", { available: 2024 }]` backed directly by W3C WebDX `web-features`; automatically exempts `@supports`-guarded progressive enhancement! | **Yes** (`css/no-invalid-properties`, `css/no-invalid-at-rules`, `css/no-invalid-at-rule-placement`, `css/no-unmatchable-selectors`, `css/no-invalid-named-grid-areas`). Also has `css/no-important`, `css/use-layers`, `css/prefer-logical-properties`, `css/relative-font-units`. | **No** (checks `use-layers` name pattern, not exact 6-layer header order on bundled `dist/`, nor `@property` ban, nor hyphenless custom-tag ban, nor zero-JS package contract). | Medium: requires adding `eslint` + `@eslint/css` (strictly scoped to `src/**/*.css` and `docs/**/*.css` while `oxlint` continues handling JS/TS). |
| **Stylelint + `stylelint-plugin-use-baseline`** | Via third-party community plugin (`stylelint-plugin-use-baseline`, `stylelint-browser-compat`, or `doiuse`). | Yes (rich legacy rule ecosystem). | Only via custom PostCSS/Stylelint plugins (re-implementing what `stylesheet-contract.ts` already does on LightningCSS). | Heavy (PostCSS + Stylelint + community compat plugins). |
| **`oxlint`** | **No.** As of 2026, `oxlint` does not natively lint standalone `.css` files (`oxc_css_parser` powers `oxfmt`, not `oxlint` rules). | No. | No. | Already installed for JS/TS. |

**Key takeaway:** `src/stylesheet-contract.ts` is **not** reinventing Stylelint—it enforces `no-more-css`'s exact architectural contract on the compiled LightningCSS bundle. However, relying solely on LightningCSS `targets` leaves a real blind spot: an agent can accidentally write a Baseline 2025/2026 or Limited-availability CSS feature and neither `build:css` nor Chromium-only local tests will flag it until Linux WebKit/Firefox CI fails (or even worse, if all three latest CI browsers support a Baseline 2025 feature that violates the Baseline 2024+ promise). `@eslint/css` (`css/use-baseline` with `{ available: 2024 }`) directly closes that gap using the authoritative `web-features` dataset.

### 3.2 `size-limit` vs. Built-In Node `node:zlib` Check

Primary source: [ai/size-limit](https://github.com/ai/size-limit).

- **`size-limit`** shines for JS libraries that need tree-shaking simulation, bundler execution (`@size-limit/webpack`, `@size-limit/esbuild`), and estimated JS parse/execution time budgets.
- For `no-more-css`, `src/build-css.ts` already produces the exact 4 published CSS bundles (`dist/{index,core,components,colors}.min.css`) via LightningCSS. Measuring raw, `zlib.gzipSync(buf, { level: 9 }).byteLength`, and `zlib.brotliCompressSync(buf).byteLength` takes ~15 lines of zero-dependency Node code inside `src/build-css.ts` (plus a budget assertion in `src/*.test.ts`). Adding `size-limit` + `@size-limit/file` would add ~30+ transitive packages to compute two built-in `node:zlib` calls.

---

## 4. Honest Verdict: Reinventing the Wheel vs. Genuinely Justified Custom

| Area | Current Implementation | Verdict | Concrete Recommendation |
| :--- | :--- | :--- | :--- |
| **1. `scripts/inspect-section.ts`** | Wraps `@playwright/cli` + `startFixtureServer()` (loopback port) for single PNG capture | **Hybrid — Rewrite script on direct Playwright Node API; drop redundant `@playwright/cli` devDep** | Rewrite `inspect-section.ts` directly on `playwright` + `VIRTUAL_ORIGIN` (`tests/rendered/harness.ts`) so it is 100% sandbox-safe, faster (1 process instead of 6 CLI spawns + daemon), and supports interactive states (`--hover`, `--focus`, `--forced-colors`, `--reduced-motion`, `--aria-snapshot`, WebP/PNG). Remove `@playwright/cli` from `devDependencies` and document `npx playwright cli` (already bundled in `playwright`) with an optional `.playwright/cli.config.json` (`initPage`) strictly for ad-hoc multi-turn exploratory debugging. |
| **2. `scripts/review.ts` + `scripts/review-serve.ts`** | Custom git-base (`git archive` + LightningCSS + `VIRTUAL_ORIGIN`) Before/After HTML gallery + hardened SSH static server | **Hybrid — Keep custom architecture; plug in `pixelmatch` + `pngjs` (or `odiff-bin`)** | **Genuinely justified custom.** No OSS tool compares `git merge-base` CSS against working-tree CSS on the same live fixture offline without committed golden PNGs or SaaS. Upgrade `review.ts` by replacing pure `beforeBuf.equals(afterBuf)` with `pixelmatch` + `pngjs` (or `odiff-bin`) to: (a) ignore subpixel anti-aliasing noise, (b) generate a third **Diff** image highlighting changed pixels + exact `% changed` badge, and (c) optionally add a zero-dependency CSS/inline-HTML Before/After overlay slider to `.review/index.html`. Keep `review-serve.ts` as-is (tiny, tested, SSH-friendly, host-checked). |
| **3. `tests/rendered/` runner** | `node --test` + raw `playwright` + `@axe-core/playwright` + `VIRTUAL_ORIGIN` | **Keep custom OR adopt bundled `playwright/test` (marginal trade-off)** | **Not a clear wheel-reinvention either way—choose based on what you add next:**<br>• **Keep `node --test`** if rendered tests stay focused on computed-style invariants + `axe-core` and you value one unified `npm test` command with fast shared browser lifecycles.<br>• **Migrate `tests/rendered/` to `playwright/test`** (already installed via `playwright`, zero new deps, `open: 'never'`, no `webServer` so 100% sandbox-safe) *if* you plan to expand the matrix to `forcedColors`, `reducedMotion`, `toMatchAriaSnapshot()` structural regression tests, and CI trace artifacts on failures. Avoid Vitest Browser Mode and Storybook. |
| **4. `src/stylesheet-contract.ts` + bundle-size budget** | Custom LightningCSS AST contract assertions; planned size summary/budget in `src/build-css.ts` | **Hybrid — Keep contract + custom `node:zlib` budget; add `@eslint/css` for Baseline 2024 linting** | • **Keep `src/stylesheet-contract.ts`**: enforces `no-more-css`-specific bundled-output invariants that no off-the-shelf linter checks.<br>• **Keep bundle-size check custom**: 15 lines of `node:zlib` (`gzipSync` + `brotliCompressSync`) in `src/build-css.ts` + test budget assertion; skip `size-limit`.<br>• **Adopt `@eslint/css`** (minimal `eslint.config.mjs` targeting `src/**/*.css` only) for `css/use-baseline: ["error", { available: 2024 }]` + `css/no-invalid-properties` + `css/no-unmatchable-selectors`—this is the one place where LightningCSS leaves a genuine verification gap that an official, W3C-WebDX-backed standard tool solves cleanly. |

---

## 5. Primary Source References

- **Playwright & Playwright CLI / MCP / Test**
  - Microsoft Playwright CLI repository: <https://github.com/microsoft/playwright-cli>
  - Microsoft Playwright MCP repository: <https://github.com/microsoft/playwright-mcp>
  - Playwright Visual Comparisons (`toHaveScreenshot`): <https://playwright.dev/docs/test-snapshots>
  - Playwright ARIA Snapshots (`toMatchAriaSnapshot`): <https://playwright.dev/docs/aria-snapshots>
  - Playwright Reporters (`html`, `open: 'never'`): <https://playwright.dev/docs/test-reporters>
  - Playwright Emulation (`colorScheme`, `forcedColors`, `reducedMotion`): <https://playwright.dev/docs/emulation>
  - Installed package sources verified in repo: `node_modules/@playwright/cli/README.md`, `node_modules/@playwright/cli/playwright-cli.js`, `node_modules/playwright/package.json`, `node_modules/playwright-core/lib/tools/cli-client/session.js`.
- **Alternative Agent Browser Tools**
  - Vercel Labs `agent-browser`: <https://github.com/vercel-labs/agent-browser> and <https://agent-browser.dev>
  - Chrome DevTools MCP (`ChromeDevTools/chrome-devtools-mcp`): <https://github.com/ChromeDevTools/chrome-devtools-mcp>
- **Test Runners, Component Workbenches & Visual Regression**
  - Vitest Browser Mode & Visual Regression: <https://vitest.dev/guide/browser/>, <https://vitest.dev/guide/browser/visual-regression-testing>, <https://vitest.dev/guide/browser/config>
  - Storybook HTML-Vite, a11y, and Vitest addons: <https://storybook.js.org/docs/get-started/frameworks/html-vite>, <https://storybook.js.org/docs/writing-tests/integrations/vitest-addon>, <https://storybook.js.org/docs/writing-tests/accessibility-testing>
  - BackstopJS: <https://github.com/garris/BackstopJS>
  - Lost Pixel (archived April 2026): <https://github.com/lost-pixel/lost-pixel>
  - Argos CI: <https://github.com/argos-ci/argos> and <https://argos-ci.com/docs/playwright>
  - Pixelmatch & ODiff: <https://github.com/mapbox/pixelmatch>, <https://github.com/dmtrKovalenko/odiff>
- **CSS Static Analysis, Baseline & Bundle Budgets**
  - ESLint official CSS plugin (`@eslint/css`) & `use-baseline` rule: <https://github.com/eslint/css>, <https://github.com/eslint/css/blob/main/docs/rules/use-baseline.md>, <https://web.dev/articles/baseline-in-eslint>
  - LightningCSS transpilation & targets: <https://lightningcss.dev/transpilation.html>, <https://github.com/parcel-bundler/lightningcss>
  - Oxlint (JS/TS linter scope): <https://oxc.rs/docs/guide/usage/linter.html>
  - Stylelint & Baseline plugins: <https://stylelint.io>, <https://www.npmjs.com/package/stylelint-plugin-use-baseline>
  - Size Limit: <https://github.com/ai/size-limit>
