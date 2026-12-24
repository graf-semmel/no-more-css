# No More CSS: Core v1 Polish, Boundary Sharpening & Rendered Verification

Status: ready-for-agent
Labels: ready-for-agent

## Problem Statement

Although the initial 3+1 layered architecture refactor compiled and passed static CSS contract tests, dropping **Core** onto a plain semantic HTML5 page currently exposes visual, ergonomic, and layer-boundary defects:

- **Lopsided drop-in pages and landmark collisions**: Top-level page landmarks do not center or constrain content width on wide viewports (leaving tables, forms, and rules stretching edge-to-edge while paragraphs stop at `65ch`), top-level headers apply flex, padding, and borders that collide with navigation bars, bare `<aside>` elements apply callout box chrome that fights sidebar **Layouts**, and footer `<nav>` links render unstyled and glued together.
- **Unreadable links and over-aggressive overlay defaults**: Because the default primary token is near-black charcoal in light mode, inline links are nearly indistinguishable from body text and show almost no hover change; meanwhile, generic `[popover]` elements receive a full-screen dimmed, blurred backdrop intended only for modal `<dialog>` elements.
- **Fragile form mechanics and leaky Core vs. Component boundaries**: Stripping native `<select>` appearance and injecting replacement chevrons and decorative field icons through wrapped-label pseudo-elements breaks standard sibling `<label for>` markup (leaving `<select>` with no dropdown indicator), collides with browser password managers and number spinners, and misaligns on wrapped labels or alternate input densities. At the same time, keeping the switch control outside **Core** forces **Core** form selectors to hardcode exclusions for a **Component**, while common single-element semantic controls (link-as-button, inline control groups, indeterminate progress bars) are missing from **Core**.
- **Reset and utility footguns**: Setting all `<svg>` elements to block breaks inline icons, headings inside containers keep awkward top margins on first children, `[hidden]` is silently overridden by flex and grid utility classes, `.outline` shorthand borders wipe out asymmetric borders on **Components**, density classes apply heading-sized fluid typography globally to arbitrary containers, and half of the 31 alignment utilities either use confusing naming (`.content-*` for `justify-content`) or are silent no-ops in Flexbox.
- **Zero rendered verification**: All existing tests inspect compiled CSS text via regex. None render **Core** in a real browser, measure bounding boxes or overflow, verify WCAG AA contrast in light and dark modes, or give coding agents a fast, token-budgeted visual feedback loop.

## Solution

Stabilize and sharpen **Core** first—alongside the domain glossary, ADRs, and architecture catalog—so that dropping `no-more-css/core` onto standard semantic HTML5 produces a cohesive, accessible, predictable page out of the box, backed by a real-browser verification seam:

1. **Classless Top-Level Framing & Contextual Navigation**: Frame top-level `body > header`, `body > main`, and `body > footer` automatically with a configurable page-width token (no `.container` or `.prose` utilities for now) so **Core** pages look balanced immediately while Layer 3 **Layouts** override framing cleanly via cascade layer precedence. Retire the redundant `.navbar` **Component** and let **Core** style `<nav>` contextually—horizontal bar inside headers, vertical stack inside footers, asides, and default contexts—with clean link targets and `[aria-current="page"]` states. Scope bare `<aside>` callout styling to content contexts (`main` and `article`) and remove the asymmetric paragraph-only width cap.
2. **Sharp Core vs. Component Boundary & Rock-Solid Forms**: Move single-element HTML5/ARIA form and action primitives (`input[type="checkbox"][role="switch"]`, `a[role="button"]`, `[role="group"]`, indeterminate `<progress>`) into **Core**, keeping multi-part UI structures and stateful ARIA controls in **Components**. Drop fragile wrapped-label auto-icons on text/email/password/tel/url/number fields, render `<select>`'s dropdown indicator directly on `<select>` so both wrapped `<label>` and sibling `<label for>` markup work identically, and style invalid states (`:user-invalid`, `[aria-invalid="true"]`) plus explicit valid states (`[aria-invalid="false"]`).
3. **Resilient Color, Overlay & Reset Defaults**: Keep `--primary` neutral/monochrome while decoupling inline links via `--link` (defaulting to `--info`) and an unset `--link-hover` **Derived override token** with a permanent subtle underline. Limit dimmed blurred backdrops to `<dialog>` (keeping `[popover]` non-modal), keep inline `<svg>` inline, zero `:first-child` heading top margins, and preserve asymmetric borders when `.outline` is applied.
4. **Tightened Curated Utilities**: Keep curated utilities inside **Core**, trim alignment utilities from 31 to the 15 high-leverage essentials (renaming `.content-*` to `.justify-*` and dropping Flexbox no-ops), add `.visually-hidden`, scope `.xs`–`.xl` density to interactive controls with control-appropriate font sizes, and protect `[hidden]` at the end of `@layer utilities` without `!important`.
5. **Standalone Core Kitchen-Sink Fixture & Two-Tier Verification**: Introduce a zero-custom-CSS **Core** kitchen-sink HTML fixture tested by a deterministic, zero-LLM-token Playwright + `axe-core` suite (computed styles, layout/overflow invariants, interactive states, and WCAG AA contrast across mobile/desktop and light/dark/subtree themes, with cross-browser coverage in Chromium, Firefox, and WebKit), paired with token-monitored `@playwright/cli` usage for on-demand agent visual checks.

## User Stories

1. As a developer dropping **Core** onto a plain semantic HTML5 document with zero utility classes, I want top-level header, main, and footer landmarks to center cleanly within a readable default page width, so that the page looks cohesive immediately on both mobile and wide desktop screens.
2. As a developer customizing page width for a wider dashboard or narrower essay, I want a public `--page-width` theme token controlling the classless landmark column width, so that I can adjust framing in one line without adding wrapper markup.
3. As a developer adopting a Layer 3 **Layout** (such as a sidebar or three-panel workspace), I want `@layer layout` rules to override **Core**'s classless landmark width cleanly without fighting a rigid `body` CSS Grid, so that opting into full-bleed page structures stays effortless.
4. As a developer building a top navigation bar with standard HTML5 (`<header><nav>...</nav></header>`), I want **Core** to render header navigation horizontally with clean link spacing, hover tint, and `[aria-current="page"]` active styling automatically, so that I never need a `.navbar` class or suffer double padding and double borders.
5. As a developer placing `<nav>` inside a `<footer>`, `<aside>`, or `<main>` table of contents, I want links inside those navigation regions to stack vertically with clean spacing, so that footer columns and sidebars are readable out of the box.
6. As a developer placing an `<aside>` inside `<main>` or `<article>`, I want it to render as a subtle content callout, while a top-level `body > aside` stays unstyled, so that sidebar **Layouts** never have to undo callout padding, borders, or surface backgrounds.
7. As a reader scanning a content page, I want paragraphs, lists, blockquotes, tables, and headings to share a coherent column measure rather than paragraphs stopping abruptly at `65ch` while neighboring lists span the entire viewport, so that vertical rhythm feels intentional.
8. As a developer theming a site with a neutral or dark brand `--primary`, I want inline links to use a decoupled `--link` token (defaulting to an accessible blue) with an unset `--link-hover` **Derived override token** and a subtle underline, so that links are always clearly distinguishable from body text, pass WCAG AA contrast in light and dark modes, show visible hover feedback, and stay independently customizable.
9. As a developer who wants inline links to match my custom `--primary` brand hue, I want to be able to set `--link: var(--primary)` on `:root` or a subtree, so that opting into unified brand-colored links takes one CSS declaration and automatically recomputes hover color.
10. As a developer styling interactive navigation actions as buttons (`<a href="..." role="button">`), I want `a[role="button"]` to match `<button>` identically across default styling, **Semantic intents**, **Surface modifiers**, hover/focus states, and `.xs`–`.xl` density, so that navigation calls-to-action look consistent without JavaScript click handlers.
11. As a developer building a toggle switch with `<input type="checkbox" role="switch">`, I want it styled directly by **Core** forms without importing **Components**, so that every native HTML5/ARIA form control works in **Core** and form stylesheets contain zero cross-layer exclusions.
12. As a developer building a search bar, newsletter signup, or inline filter with `<fieldset role="group">` or `<div role="group">`, I want adjacent inputs, selects, and buttons inside `[role="group"]` to join cleanly along shared radii and borders, so that compound inline controls work with semantic ARIA markup.
13. As a developer writing accessible forms with either wrapped `<label>Email <input></label>` or sibling `<label for="email">Email</label><input id="email">`, I want `<select>` dropdown indicators, spacing, and required/validation treatments to work consistently for both markup styles, so that I am never forced into a single label nesting pattern.
14. As a developer using `<input type="email">`, `password`, `tel`, `url`, or `number`, I want clean inputs without automatically injected decorative icons, so that my fields never collide with browser password managers, autofill badges, or native number spinners.
15. As a developer presenting server-side or client-side form validation, I want **Core** to highlight invalid fields via `:user-invalid` and `[aria-invalid="true"]` with `--danger` and explicitly validated fields via `[aria-invalid="false"]` with `--success` (without turning untouched fields green automatically), so that form feedback is accurate and never premature.
16. As a developer showing an indeterminate loading bar with `<progress>` (no `value` attribute), I want **Core** to render a clean, reduced-motion-respecting indeterminate state alongside determinate `<progress value="...">` bars, so that native progress indicators cover both known and unknown durations.
17. As a developer using `[popover]` for tooltips, dropdown menus, or contextual panels alongside `<dialog>` for modals, I want only `dialog::backdrop` to dim and blur the background while `[popover]` stays non-modal by default, so that lightweight popovers never obscure the whole page.
18. As a developer placing inline `<svg>` icons inside links, buttons, badges, or prose paragraphs, I want `<svg>` elements to flow inline cleanly rather than breaking onto a new line, so that iconography works naturally with text.
19. As a developer placing headings inside cards, dialogs, alerts, details panels, or asides, I want `:first-child` headings to have zero top margin, so that container padding stays visually balanced without manual margin overrides.
20. As a developer toggling visibility with the standard HTML `hidden` attribute on flex or grid containers (`<div class="row" hidden>`), I want `[hidden]` to reliably hide the element without using `!important`, so that standard HTML hiding never silently fails when combined with **Core** utilities.
21. As a developer applying `.outline` to elements with asymmetric borders (such as `[role="alert"]`'s `4px` start border), I want `.outline` to adjust border color and style without overwriting custom border widths, so that **Surface modifiers** compose cleanly with **Components**.
22. As a developer using **Core** layout utilities, I want a focused set of 15 high-leverage alignment helpers (`.items-*`, `.justify-*`, `.place-items-center`, `.self-start/center/end`) plus `.visually-hidden`, with Flexbox no-op classes removed, so that every utility class behaves predictably and the surface area stays easy to memorize.
23. As a developer adjusting control sizes with `.xs`, `.sm`, `.md`, `.lg`, or `.xl`, I want those density modifiers scoped to interactive controls using control-appropriate font sizes, so that resizing a button or input looks proportional and never collides with arbitrary layout containers.
24. As a maintainer or contributor reading domain documentation, I want the glossary, ADRs, design system documentation, and per-layer catalog to accurately reflect the current codebase and sharpened **Core** vs. **Component** boundary, so that humans and agents share a single source of truth.
25. As a maintainer verifying **Core** changes locally or in CI, I want a standalone, zero-custom-CSS **Core** kitchen-sink fixture exercised by headless Playwright + `axe-core` across mobile/desktop viewports and light/dark/subtree themes (plus cross-browser Chromium, Firefox, and WebKit runs), so that layout overflows, broken form chrome, contrast regressions, and Baseline 2024+ browser differences are caught automatically with zero LLM token cost.
26. As an AI coding agent or developer visually inspecting a UI change, I want `@playwright/cli` configured to inspect targeted anchor sections of the kitchen-sink fixture with strict token-budget guardrails and size visibility, so that visual verification stays fast, cross-browser capable, and protected against context/cost blow-ups.

## Implementation Decisions

### 1. Domain Model & Architecture Documentation
- **Glossary alignment**: Clarify that **Core** covers standard HTML5 semantic elements, single-element semantic/ARIA form and action primitives (switch, link-as-button, inline control group), classless top-level page framing, theme tokens, and curated utilities; reserve **Component** for multi-part reusable UI patterns or stateful ARIA controls (Card, Alert, Badge, Drawer, Tabs).
- **ADR amendments**: Update ADR-0002 to reflect the sharpened **Core** vs. **Component** boundary, classless `body > header/main/footer` page framing, and retiring `.navbar` in favor of contextual semantic `<nav>`. Update ADR-0003 to record `--link` and unset `--link-hover` as a **Derived override token**. Do not add an ADR for Playwright or `@playwright/cli` because verification tooling is easily reversible; document the workflow and token guardrails in agent instructions instead.
- **Catalog & metadata sync**: Update the per-layer catalog, design system documentation, and package description to match the post-refactor modules and settled **Core** scope.

### 2. Classless Framing, Landmarks & Contextual Navigation
- **Classless page width**: Center `body > :is(header, main, footer)` via `inline-size: min(var(--page-width, 65rem), 100%)` with `margin-inline: auto` and clean inline/block padding. Do not add `.container` or `.prose` utilities for now. Layer 3 **Layouts** in `@layer layout` override this framing cleanly because `@layer layout` sits above `@layer base`.
- **Retire `.navbar` Component**: Remove `.navbar` from the **Components** bundle and component documentation recipes, and update the documentation site layout to use semantic `<header><nav>` and footer `<nav>` directly.
- **Contextual `<nav>` in Core**: Reset list markers and margins on all navigation lists, provide comfortable link hit areas, hover tint, and `[aria-current="page"]` active state across all `<nav>` elements. Lay out header navigation (`header > nav` and its nested lists) horizontally with wrap and space-between alignment; stack links vertically inside `footer nav`, `aside nav`, and default `<nav>` contexts (allowing `<nav class="row">` as an opt-in horizontal escape hatch elsewhere).
- **Scoped `<aside>` & balanced measure**: Scope bare `<aside>` callout styling to content contexts (`main aside`, `article aside`) so top-level `body > aside` sidebars stay neutral for **Layouts**. Remove the global `p { max-inline-size: 65ch }` constraint so prose aligns cleanly with neighboring lists, tables, and headings inside `--page-width`.

### 3. Theme, Color Tokens, Reset & Overlay Polish
- **Monochrome primary + decoupled link tokens**: Retain the neutral monochrome `--primary` / `--primary-content` pair. Introduce `--link` (defaulting to `var(--info)`) and leave `--link-hover` unset on `:root` as a **Derived override token** evaluated at point of use via OKLCH `color-mix()` toward `--background-content`. Keep a subtle underline (`text-underline-offset`) on inline links for WCAG 1.4.1 compliance.
- **Reset & typography hygiene**: Keep inline `<svg>` elements flowing inline (remove `<svg>` from the global `display: block` media rule while preserving `max-inline-size: 100%`). Zero `margin-block-start` on `:first-child` headings (`h1`–`h6`) and add `line-height: 0` protection on `sub`/`sup`.
- **Overlay backdrop separation**: Keep the dimmed, blurred modal `::backdrop` styling on `<dialog>` only; leave `[popover]::backdrop` transparent/non-modal by default so tooltips, menus, and popovers never dim the page.

### 4. Core Form & Action Primitives and Surface Modifiers
- **Single-element primitives in Core**:
  - Move `input[type="checkbox"][role="switch"]` into **Core** forms and remove it from the **Components** bundle (eliminating cross-layer `[role="switch"]` exclusions from **Core**).
  - Style `a[role="button"]` with complete visual parity to `<button>` across base styles, **Semantic intents**, **Surface modifiers**, disabled/aria-disabled handling, and `.xs`–`.xl` density.
  - Add `[role="group"]` inline control grouping (joining adjacent inputs, selects, and buttons cleanly into a single row with shared inner borders/radii).
  - Add indeterminate `<progress>` styling (when `value` is omitted) gated by `--transition-duration` / `prefers-reduced-motion`.
- **Simplified, markup-agnostic forms**:
  - Remove decorative auto-injected `label::after` icons on `email`, `password`, `tel`, `url`, and `number` inputs.
  - Style `<select>`'s dropdown indicator directly on `<select>` (using theme-safe styling that works regardless of whether `<label>` wraps `<select>` or references it via `for=`).
  - Support both wrapped `<label>` and sibling `<label for>` layouts consistently, including required indicators and helper `<small>` text.
  - Style invalid states via `:user-invalid` and `[aria-invalid="true"]` (`--danger`) and explicit valid states via `[aria-invalid="false"]` (`--success`), deliberately excluding automatic `:user-valid`.
- **Non-destructive `.outline`**: Update `.outline` to set `background-color: transparent`, `color`, `border-style: solid`, and `border-color` without a `border: 1px solid ...` shorthand that clobbers asymmetric borders such as `[role="alert"]`'s `4px` start border (falling back to a `1px` width only when an element has no border width).

### 5. Curated Core Utilities & `[hidden]` Protection
- **Focused alignment utilities**: Trim the 31 alignment classes to the 15 high-leverage essentials: `.items-start`, `.items-center`, `.items-end`, `.items-baseline`, `.items-stretch`, `.justify-start`, `.justify-center`, `.justify-end`, `.justify-between`, `.justify-around`, `.justify-evenly` (renamed from `.content-*`), `.place-items-center`, `.self-start`, `.self-center`, and `.self-end`. Drop Flexbox no-op utilities (`.justify-items-*`, `.justify-self-*`) and redundant defaults.
- **Accessibility & visibility helpers**: Add `.visually-hidden` to `@layer utilities`. Place `[hidden] { display: none; }` at the very end of `@layer utilities` (after `.row`, `.column`, `.grid`) so `[hidden]` always beats layout display utilities via cascade order with zero `!important`.
- **Scoped density modifiers**: Scope `.xs`, `.sm`, `.md`, `.lg`, and `.xl` to interactive controls (`button`, `a[role="button"]`, `input`, `select`, `textarea`) with control-appropriate font sizes (`0.75rem` through `1.125rem`) rather than heading-scale `clamp()` values.

### 6. Core Kitchen-Sink Fixture & Verification Architecture
- **Standalone Core fixture**: Provide a zero-custom-CSS, zero-**Component** HTML5 fixture importing only the built **Core** stylesheet, organized into stable anchor-ID'd sections (`#landmarks`, `#typography`, `#links-lists`, `#tables`, `#buttons-intents`, `#forms-wrapped`, `#forms-sibling`, `#primitives`, `#utilities`, `#theme-subtrees`) covering light, dark, and nested `[data-theme]` states.
- **Playwright + `axe-core` + `@playwright/cli`**: Add Playwright and `@axe-core/playwright` as dev dependencies to drive deterministic headless rendered tests against the fixture, and standardize on `@playwright/cli` for on-demand cross-browser agent visual inspection. Keep `npm test` running fast Chromium checks by default, with a dedicated `test:browsers` script executing Chromium, Firefox, and WebKit for Baseline 2024+ parity.

## Testing Decisions

### What Makes a Good Test Here (Invariants vs. Taste / One-Time Checks)
- **Test durable architectural and behavioral invariants—never one-time migration tombstones or aesthetic taste locks.**
  - *Write permanent tests for*: cascade-layer purity (zero unlayered rules, zero `!important`, zero `@property`, zero hyphen-less custom tags, zero JS runtime), zero horizontal overflow at mobile and desktop viewports, `[hidden]` hiding flex/grid utility containers, `<select>` keeping a visible dropdown indicator under both wrapped and sibling `<label for>`, links remaining visually distinct from body copy with hover contrast shift, `dialog::backdrop` vs. non-modal `[popover]::backdrop`, inline `<svg>` staying inline, `:first-child` heading margins, `.outline` preserving asymmetric borders, interactive state toggles (`switch`, `details`, `dialog`, `popover`, `[aria-invalid]`), and zero WCAG AA / contrast violations via `axe-core` across light, dark, and inverted subtrees.
  - *Do NOT write permanent tombstone or change-detector tests for*: asserting that `.navbar` no longer exists, asserting exact aesthetic values (like an exact pixel page width or exact OKLCH lightness numbers), or freezing the exact count/list of utility class names as taste evolves. One-time deletions and migrations are verified once during PR review, not cemented into brittle tests.

### Testing Seams (2 Seams Total)
1. **Existing Seam — Compiled Stylesheet & Package Contract (`node --test` against LightningCSS outputs)**:
   - Prior art: existing stylesheet contract and bundle verification tests in the repository.
   - Verifies build-time structural invariants across all four entry points (`core`, `components`, `index`, `colors`), package export integrity, and docs build integrity. Update existing test expectations where the **Core** vs. **Component** boundary moved without adding tombstone assertions.
2. **New Seam — Real-Browser Rendered Evaluation on the Standalone Core Kitchen-Sink Fixture (Playwright + `axe-core`)**:
   - Highest rendered seam possible: loads the compiled **Core** CSS in a real browser against the standalone fixture with zero custom page CSS, exercising computed styles, geometry/overflow, interactive states, and `axe-core` WCAG AA / contrast checks across two viewports (`375×812` mobile, `1280×800` desktop) and light, dark, and nested `[data-theme]` themes.
   - Default `npm test` runs this seam in Chromium for a fast local feedback loop; `npm run test:browsers` runs the same suite across Chromium, Firefox, and WebKit.
   - Emits compact, failure-only diagnostic output (failing assertion, section/selector, computed vs. expected value—never raw HTML dumps).

### Token-Budget Discipline & Monitoring for Agent Visual Verification (`@playwright/cli`)
- **Zero LLM tokens in CI / `npm test`**: All automated verification runs deterministically in Playwright + `axe-core` with no LLM involvement.
- **Bounded, observable `@playwright/cli` loop**: Document concrete agent guardrails for on-demand visual checks:
  - Always capture **targeted section screenshots** by fixture anchor ID (e.g., `#forms-sibling`, `#primitives`) rather than full-page screenshots unless explicitly auditing whole-page framing.
  - Prefer compact ref snapshots over raw DOM inspection; never dump full page HTML into agent context.
  - Track and surface snapshot/screenshot payload size (byte/character footprint and image dimensions, with soft warning budgets in helper scripts or workflow guidance) so agents and maintainers immediately spot token/cost spikes before they compound across iterations.

## Out of Scope

- Adding `.container` or `.prose` utilities to **Core** (deferred; classless landmark framing covers drop-in pages for now).
- Redesigning or expanding Layer 2 **Components** (Card, Alert, Badge, Drawer, Tabs) or Layer 3 **Layouts** beyond updating **Components** and docs for the retired `.navbar`, moved `switch`, and renamed `.justify-*` utilities.
- Full visual redesign or copy rewrite of the documentation site (handled after **Core** is rock-solid).
- Golden-PNG pixel-diff regression snapshots (skipped for now to avoid cross-OS font-rendering flake).
- Shipping any runtime JavaScript inside the published CSS package.

## Further Notes

- Because the documentation site previously wrapped `.navbar` inside `body > header` and relied on `.content-*` utility names, migrating the docs layout and utility demos is part of keeping `npm run check` green once **Core** and **Components** are updated.
- Work should be executed in isolated git worktrees (never directly on `main`) with `npm run check` passing before every commit or PR.
