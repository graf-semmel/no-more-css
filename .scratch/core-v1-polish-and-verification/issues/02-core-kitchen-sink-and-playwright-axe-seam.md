# 02: Standalone Core kitchen-sink fixture and Playwright + `axe-core` verification seam

**What to build:** Establish the rendered browser verification seam for **Core**: a standalone, zero-custom-CSS, zero-**Component** HTML5 kitchen-sink fixture organized into stable anchor sections, exercised by a deterministic, zero-LLM-token headless Playwright + `axe-core` test runner across mobile/desktop viewports and light/dark/nested theme subtrees, plus a token-monitored `@playwright/cli` inspection workflow for coding agents.

**Blocked by:** None (can start immediately)

**Status:** done

- [x] Standalone **Core** kitchen-sink HTML fixture imports only the built **Core** stylesheet (zero custom page CSS, zero **Components**) and exposes stable anchor sections for landmarks, typography, links and lists, tables, buttons and **Semantic intents**, wrapped-label forms, sibling-label forms, native interactive primitives, utilities, and light/dark/nested theme subtrees.
- [x] Deterministic Playwright + `axe-core` rendered test runner executes headless Chromium checks across mobile (`375×812`) and desktop (`1280×800`) viewports and light, dark, and nested theme subtrees as part of the default test command with zero LLM token consumption.
- [x] A dedicated cross-browser test script runs the same rendered Playwright + `axe-core` suite across Chromium, Firefox, and WebKit.
- [x] Rendered test failures emit compact, failure-only diagnostic messages (failing invariant, section/selector, and computed vs. expected values) without dumping raw page HTML.
- [x] On-demand `@playwright/cli` visual inspection workflow supports targeted section screenshots by fixture anchor ID and surfaces payload size and image dimensions so agents and maintainers can monitor token consumption.
- [x] Baseline rendered smoke checks and the existing repository check suite pass green so downstream **Core** tickets can add feature invariants test-first.

## Comments

- `a920888` feat(test): add standalone Core kitchen-sink fixture and Playwright/axe-core seam (merged in `feat/core-v1-polish-and-verification`; note: local macOS `firefox-1588` caveat when running cross-browser Firefox suite).
