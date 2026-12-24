# 07: Cross-browser Baseline 2024+ parity pass and token-monitored `@playwright/cli` visual sign-off

**What to build:** Verify the completed **Core** v1 polish end-to-end across Chromium, Firefox, and WebKit to eliminate any Baseline 2024+ browser rendering differences, and execute a bounded, payload-logged `@playwright/cli` visual inspection pass across the kitchen-sink sections so the release is verified both programmatically and visually before wrapping up.

**Blocked by:** 01 (Sync domain glossary, ADRs, architecture catalog, and agent verification guardrails), 03 (Classless page framing, contextual `<nav>`, scoped `<aside>`, and retiring `.navbar`), 04 (Decoupled `--link` / `--link-hover` tokens, reset/typography hygiene, and non-modal `[popover]` backdrop), 05 (Markup-agnostic forms, single-element Core primitives, and non-destructive `.outline`), 06 (Tightened Core utilities, `.visually-hidden`, scoped `.xs`–`.xl` density, and `[hidden]` protection)

**Status:** ready-for-agent

- [ ] Multi-browser rendered Playwright + `axe-core` suite passes cleanly across Chromium, Firefox, and WebKit at mobile and desktop viewports in both light and dark modes (including nested theme subtrees).
- [ ] Any Firefox or WebKit Baseline 2024+ quirks (such as `light-dark()`, `@starting-style`, `[popover]`, `<select>`, `<progress>`, or `<details>`) uncovered during cross-browser runs are fixed cleanly in **Core** with regression invariants.
- [ ] A targeted `@playwright/cli` visual audit inspects key fixture sections across mobile/desktop and light/dark modes while logging screenshot/snapshot payload footprints to confirm token consumption stays within documented guardrails.
- [ ] Full repository check suite passes green with zero warnings or regressions.
