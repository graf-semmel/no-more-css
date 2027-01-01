# Architecture Catalogs (`no-more-css`)

Authoritative per-layer inventory for the **3+1 layered architecture** defined in [`GLOSSARY.md`](GLOSSARY.md) and ADRs [0002](docs/adr/0002-layered-delivery-and-standard-html.md)–[0004](docs/adr/0004-baseline-2024-native-interactivity.md).

Every implemented item is tagged `keep` against the current `src/`, `docs/`, and `tests/` codebase. When planning future migrations, tag proposed changes with `refactor`, `move`, `new`, or `delete`.

---

## Layer 1: Core (Imported)

**Core** is distributed as an imported native CSS entry point (`no-more-css/core`, also included in the default `no-more-css` entry point). It opens with `@layer reset, theme, base, layout, components, utilities;` and contains only `@layer reset`, `@layer theme`, `@layer base`, and `@layer utilities` rules.

### 1A. Entry Points & Build

| Item                                         | Status | Source                                                      | Notes                                                                                                  |
| :------------------------------------------- | :----- | :---------------------------------------------------------- | :----------------------------------------------------------------------------------------------------- |
| Combined default entry (`no-more-css`)       | `keep` | `src/index.css`, `src/build-css.ts`                         | Imports **Core** + **Components**, built via LightningCSS to `dist/` with raw/gzip size reporting      |
| Core entry (`no-more-css/core`)              | `keep` | `src/core.css`                                              | Imports **Core** modules only (`reset` → `theme` → `base` → `utilities`)                               |
| Components entry (`no-more-css/components`)  | `keep` | `src/components.css`                                        | Imports v1 **Component** modules only                                                                  |
| Optional Colors entry (`no-more-css/colors`) | `keep` | `src/colors.css`, `src/colors/*.css`, `src/build-colors.ts` | Optional 18-hue OKLCH palette kept separate from **Core**                                              |
| Stylesheet contracts & Baseline 2024 lint    | `keep` | `src/stylesheet-contract.ts`, `eslint.config.mjs`           | Enforces layer order, zero unlayered/`!important`/JS, **Core** `<= 10 KiB` gzip, and Baseline 2024 CSS |

### 1B. `@layer reset` & `@layer theme`

| Item                                             | Status | Source               | Notes                                                                                                                      |
| :----------------------------------------------- | :----- | :------------------- | :------------------------------------------------------------------------------------------------------------------------- |
| Document reset & box-sizing                      | `keep` | `src/core/reset.css` | `min-height: 100dvh; margin: 0;`; inline `<svg>` with `max-inline-size: 100%`; `sub, sup` `line-height: 0` protection      |
| Public semantic theme tokens (`light-dark()`)    | `keep` | `src/core/theme.css` | Minimal tokens (`--primary`, `--background`, `--surface`, `--radius`, `--font-sans`, etc.) with `color-scheme: light dark` |
| Page-width token (`--page-width`)                | `keep` | `src/core/theme.css` | Configurable classless top-level landmark column width token (no `.container` or `.prose` utility)                         |
| Decoupled link tokens (`--link`, `--link-hover`) | `keep` | `src/core/theme.css` | `--link` defaults to `var(--info)`; `--link-hover` left unset on `:root` as a **Derived override token**                   |
| Root & subtree theme overrides                   | `keep` | `src/core/theme.css` | `[data-theme="light"]` and `[data-theme="dark"]` working on both `:root` and nested subtrees                               |
| Derived override tokens                          | `keep` | `src/core/theme.css` | Unset on `:root`; evaluated at point of use via `var(--*-hover, color-mix(in oklch, ...))` (`.muted` uses `in oklab`)      |
| Explicit `--*-content` contrast pairs            | `keep` | `src/core/theme.css` | Explicit contrast pairs for all **Semantic intents** (no lightness-threshold math)                                         |
| Capped 7-step T-shirt tokens                     | `keep` | `src/core/theme.css` | `--space-none`..`--space-2xl` (`0`..`3rem`), `--text-*`, `--radius-*` in `@layer theme`                                    |
| Accessibility baseline tokens & rules            | `keep` | `src/core/a11y.css`  | Unified `:focus-visible` ring token, `prefers-reduced-motion` gating, `forced-colors` rules                                |

### 1C. `@layer base` (Semantic HTML5 Elements & Single-Element Primitives)

| Item                                                                                           | Status | Source                    | Notes                                                                                                                                |
| :--------------------------------------------------------------------------------------------- | :----- | :------------------------ | :----------------------------------------------------------------------------------------------------------------------------------- |
| Classless top-level framing (`body > header/main/footer`)                                      | `keep` | `src/core/landmarks.css`  | Centers top-level landmarks within `--page-width` with clean inline/block padding; `@layer layout` overrides cleanly                 |
| Scoped `<aside>` callout                                                                       | `keep` | `src/core/landmarks.css`  | Scopes callout chrome to `:is(main, article) aside` so top-level `body > aside` stays neutral for sidebar **Layouts**                |
| Contextual `<nav>` styling                                                                     | `keep` | `src/core/landmarks.css`  | Horizontal bar inside `header > nav`; vertical stack inside `footer nav`, `aside nav`, and default contexts; `[aria-current="page"]` |
| Prose & heading typography (`h1`–`h6`, `p`, `blockquote`)                                      | `keep` | `src/core/typography.css` | Direct CSS properties, fluid `clamp()`, `text-wrap: balance`/`pretty`, zero `:first-child` heading top margin, full column measure   |
| Inline emphasis (`b`, `strong`, `em`, `abbr`, `mark`)                                          | `keep` | `src/core/typography.css` | Preserves current text color without forced brand overrides                                                                          |
| Links (`a`)                                                                                    | `keep` | `src/core/elements.css`   | Uses `--link` and unset `--link-hover` **Derived override token** with subtle underline (`text-underline-offset`)                    |
| Lists (`ul`, `ol`, `dl`, `dt`, `dd`)                                                           | `keep` | `src/core/elements.css`   | Semantic list and description-list styling                                                                                           |
| Tables (`table`, `thead`, `tbody`, `tr`, `th`, `td`)                                           | `keep` | `src/core/elements.css`   | Token-driven surfaces and borders using `var(--surface)`                                                                             |
| Code (`code`, `pre`, `kbd`, `samp`)                                                            | `keep` | `src/core/elements.css`   | Monospace token styling                                                                                                              |
| Media (`img`, `svg`, `video`, `figure`, `figcaption`)                                          | `keep` | `src/core/reset.css`      | Inline `<svg>` flows inline while preserving `max-inline-size: 100%`                                                                 |
| Buttons & link-as-button (`button`, `input[type="button\|submit\|reset"]`, `a[role="button"]`) | `keep` | `src/core/elements.css`   | Full visual parity for `a[role="button"]` across defaults, **Semantic intents**, **Surface modifiers**, and `.xs`–`.xl`              |
| Forms & inputs (`form`, `fieldset`, `legend`, `label`, `input`, `select`, `textarea`)          | `keep` | `src/core/forms.css`      | Markup-agnostic wrapped & sibling `<label for>`, `<select>` chevron on element, no auto-icons, `:user-invalid` / `[aria-invalid]`    |
| Switch (`input[type="checkbox"][role="switch"]`)                                               | `keep` | `src/core/forms.css`      | Lives directly in **Core** forms with intents, focus rings, disabled states, and `forced-colors` support                             |
| Inline control group (`[role="group"]`)                                                        | `keep` | `src/core/forms.css`      | Joins adjacent inputs, selects, and buttons cleanly with shared inner borders and outer corner radii                                 |
| Native `<details>` & `<summary>` (`<details name="...">`)                                      | `keep` | `src/core/primitives.css` | Native exclusive accordion styling                                                                                                   |
| Native `<dialog>` & `[popover]`                                                                | `keep` | `src/core/primitives.css` | Dimmed/blurred modal `::backdrop` on `<dialog>` only; `[popover]::backdrop` stays transparent/non-modal by default                   |
| Native `<progress>` & `<meter>` (incl. indeterminate `<progress>`)                             | `keep` | `src/core/primitives.css` | Determinate and reduced-motion-respecting indeterminate `<progress>` (when `value` is omitted)                                       |

### 1D. `@layer utilities` (Semantic Intents, Surface Modifiers & Curated Helpers)

| Item                                                                                                  | Status | Source                   | Notes                                                                                                                               |
| :---------------------------------------------------------------------------------------------------- | :----- | :----------------------- | :---------------------------------------------------------------------------------------------------------------------------------- |
| **Semantic intent** classes (`.primary`..`.disabled`)                                                 | `keep` | `src/core/intents.css`   | Set local `--background-color`, `--foreground-color`, and **Derived override token** hooks                                          |
| **Surface modifiers** (`.outline`, `.muted`)                                                          | `keep` | `src/core/intents.css`   | Non-destructive `.outline` with `:where(.outline)` `1px` fallback; `.muted` uses `color-mix(in oklab, ...)` to prevent hue rotation |
| Flex & grid helpers (`.row`, `.column`, `.wrap`, `.wrap-reverse`, `.grow`, `.grid`, `.col-span-full`) | `keep` | `src/core/utilities.css` | Standard class selectors; intrinsic responsive `.grid` with `min(var(--grid-min, 16rem), 100%)`                                     |
| Alignment helpers (15 essentials)                                                                     | `keep` | `src/core/utilities.css` | `.items-*`, `.justify-*` (renamed from `.content-*`), `.place-items-center`, `.self-start/center/end`                               |
| Capped 7-step T-shirt spacing (`.gap-*`, `.p-*`, `.m-*`)                                              | `keep` | `src/core/utilities.css` | All-sides only (`none`, `xs`, `sm`, `md`, `lg`, `xl`, `2xl` = `0`..`3rem`)                                                          |
| Sizing helpers (`.w-full`, `.h-full`)                                                                 | `keep` | `src/core/utilities.css` | Full-width / full-height helpers                                                                                                    |
| Accessibility & visibility (`.visually-hidden`, `[hidden]`)                                           | `keep` | `src/core/utilities.css` | `.visually-hidden` helper; `[hidden] { display: none; }` placed last in `@layer utilities` (zero `!important`)                      |
| Interactive control density modifiers (`.xs`, `.sm`, `.md`, `.lg`, `.xl`)                             | `keep` | `src/core/utilities.css` | Scoped to `button`, `a[role="button"]`, `input`, `select`, `textarea` with control-appropriate font sizes                           |

---

## Layer 2: Components (Imported v1 Bundle + Copy-Paste Recipes)

**Components** are multi-part reusable UI patterns or stateful ARIA controls not natively provided by HTML. They ship in a single v1 bundle (`no-more-css/components`, also in the default bundle) and as copy-pasteable `@layer components` recipes sourced directly from `src/components/`. Every recipe opens with `@layer reset, theme, base, layout, components, utilities;`.

| Component                                                                                | Status | Source                      | Notes                                                                       |
| :--------------------------------------------------------------------------------------- | :----- | :-------------------------- | :-------------------------------------------------------------------------- |
| **Card** (`.card`)                                                                       | `keep` | `src/components/card.css`   | Padded by default with header, footer, and full-bleed media support         |
| **Alert** (`[role="alert"]`)                                                             | `keep` | `src/components/alert.css`  | Semantic callout consuming **Semantic intents** and **Surface modifiers**   |
| **Badge** (`.badge`)                                                                     | `keep` | `src/components/badge.css`  | Compact pill/label consuming **Semantic intents** and **Surface modifiers** |
| **Drawer** (`[popover]`, `<dialog>`)                                                     | `keep` | `src/components/drawer.css` | Native Top Layer drawer using `[popover]` / `<dialog>`                      |
| **Tabs** (`[role="tablist"]`, `[role="tab"][aria-selected="true"]`, `[role="tabpanel"]`) | `keep` | `src/components/tabs.css`   | ARIA state-styled tab panel (zero JS runtime in CSS package)                |

---

## Layer 3: Layouts (Copy-Paste Only, Never Imported)

**Layouts** are real-world page structures built from semantic HTML landmarks (`<header>`, `<nav>`, `<main>`, `<aside>`, `<footer>`) and modern Flex, Grid, Subgrid, and Container Queries wrapped in `@layer layout` with the idempotent layer order header. They are **never** imported from npm.

| Layout                     | Status | Source                                               | Notes                                                                                    |
| :------------------------- | :----- | :--------------------------------------------------- | :--------------------------------------------------------------------------------------- |
| **Three-Panel Workspace**  | `keep` | `docs/src/layouts/recipes/three-panel-workspace.css` | Top header, side nav, main workspace, and inspector aside                                |
| **Left Sidebar**           | `keep` | `docs/src/layouts/recipes/left-sidebar.css`          | Two-column page **Layout** with left sidebar collapsing cleanly on narrow viewports      |
| **Right Sidebar**          | `keep` | `docs/src/layouts/recipes/right-sidebar.css`         | Two-column page **Layout** with right sidebar collapsing cleanly on narrow viewports     |
| **Centered Prose / Docs**  | `keep` | `docs/src/layouts/recipes/centered-prose-docs.css`   | Comfortable reading measure with optional table-of-contents aside                        |
| **Sticky Header & Footer** | `keep` | `docs/src/layouts/recipes/sticky-header-footer.css`  | Full-viewport `min-height: 100dvh` page structure with sticky header and anchored footer |
| **Split-Screen**           | `keep` | `docs/src/layouts/recipes/split-screen.css`          | 50/50 hero, auth, or comparison split collapsing vertically on small screens             |
| **Dashboard Bento Grid**   | `keep` | `docs/src/layouts/recipes/dashboard-bento-grid.css`  | Container-query / subgrid bento layout for mixed-span cards                              |

---

## Layer 4: Teaching Layer (Vertical Across Core, Components, and Layouts)

The **Teaching layer** runs vertically across all three horizontal layers to teach idiomatic Baseline 2024+ CSS.

| Teaching Artifact                         | Status | Source                                                                      | Notes                                                                                                                   |
| :---------------------------------------- | :----- | :-------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------- |
| **Source-as-textbook CSS comments**       | `keep` | `src/core/*.css`, `src/components/*.css`                                    | Clear, concise comments explaining non-obvious modern CSS decisions                                                     |
| **CSS Anatomy component & live previews** | `keep` | `docs/src/components/CssAnatomy.astro`, `docs/src/components/Preview.astro` | Inline teaching callouts paired with live previews across docs pages                                                    |
| **Guide: Breaking Out Cleanly**           | `keep` | `docs/src/pages/breaking-out.astro`                                         | Explains unlayered overrides, scoping, Astro styles, and owning copied recipes                                          |
| **Docs reference pages**                  | `keep` | `docs/src/pages/*.astro`                                                    | `theme`, `typo`, `layout`, `layouts`, `form`, `interactive`, `components`, `breaking-out`                               |
| **Standalone Core kitchen-sink fixture**  | `keep` | `tests/fixtures/core-kitchen-sink.html`                                     | Zero-custom-CSS HTML5 fixture backing virtual-origin Playwright + `axe-core` tests, `visual:inspect`, and `visual:diff` |
