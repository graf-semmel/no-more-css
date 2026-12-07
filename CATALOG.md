# Architecture Catalogs (`no-more-css`)

Authoritative per-layer inventory for the **3+1 layered architecture** defined in [`GLOSSARY.md`](GLOSSARY.md) and ADRs [0002](docs/adr/0002-layered-delivery-and-standard-html.md)–[0004](docs/adr/0004-baseline-2024-native-interactivity.md).

Every item is tagged with its migration status against the current `src/` and `docs/` codebase:

- **`keep`**: Exists and aligns with v1 architecture (minor cleanup/layer wrapping only).
- **`refactor`**: Exists in `src/`, requires structural, selector, token, or native-primitive rework.
- **`move`**: Exists in `src/`, relocates to a different layer or entry point.
- **`new`**: Not yet present in the codebase; to be created for v1.
- **`delete`**: Legacy artifact or pattern to be removed completely.

---

## Layer 1: Core (Imported)

Core is distributed as an imported native CSS entry point (`no-more-css/core`, also included in the default `no-more-css` entry point). It opens with `@layer reset, theme, base, layout, components, utilities;` and contains only `@layer reset`, `@layer theme`, `@layer base`, and `@layer utilities` rules.

### 1A. Entry Points & Build

| Item                                         | Status   | Current Source                                                                                  | Target / Notes                                                       |
| :------------------------------------------- | :------- | :---------------------------------------------------------------------------------------------- | :------------------------------------------------------------------- |
| Combined default entry (`no-more-css`)       | `new`    | `src/all.css` (legacy output)                                                                   | Native CSS entry importing Core + Components, built via LightningCSS |
| Core entry (`no-more-css/core`)              | `new`    | —                                                                                               | Native CSS entry importing Core modules only                         |
| Optional Colors entry (`no-more-css/colors`) | `move`   | `src/colors.css`, `src/colors/*`, `src/build-colors.ts`                                         | Moved out of Core into optional `no-more-css/colors` entry point     |
| Sass entry & generators                      | `delete` | `src/all.scss`, `src/spacing.scss`, `src/dimension.scss`, `src/size.scss`, `src/utilities.scss` | Remove Sass dependencies, `.scss` files, and `build:scss` script     |
| Empty placeholder files                      | `delete` | `src/color.css`, `src/tokens.css`                                                               | Remove unused 0-byte files                                           |

### 1B. `@layer reset` & `@layer theme`

| Item                                              | Status     | Current Source      | Target / Notes                                                                                                                                                 |
| :------------------------------------------------ | :--------- | :------------------ | :------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Document reset & box-sizing                       | `refactor` | `src/style.css`     | Replace `100vw` / `overflow-x: hidden` with `min-height: 100dvh; margin: 0;` in `@layer reset`                                                                 |
| Public semantic theme tokens (`light-dark()`)     | `refactor` | `src/theme.css`     | Minimal public tokens (`--primary`, `--background`, `--surface`, `--radius`, `--font-sans`, etc.) using `light-dark()` + `:root { color-scheme: light dark; }` |
| Root & subtree theme overrides                    | `refactor` | `src/theme.css`     | `[data-theme="light"]` and `[data-theme="dark"]` working on both `:root` and nested subtrees                                                                   |
| Derived override tokens                           | `new`      | —                   | Unset on `:root`; evaluated at point of use via `var(--*-hover, color-mix(in oklch, ...))` and `var(--*-muted, color-mix(in oklch, ...))`                      |
| Explicit `--*-content` contrast pairs             | `keep`     | `src/theme.css`     | Explicit contrast pairs for all semantic intents (no lightness-threshold math)                                                                                 |
| Semantic intent classes (`.primary`..`.disabled`) | `refactor` | `src/base.css`      | Set local `--background-color`, `--foreground-color`, and derived override hooks; remove `oklch(from ... calc(l + var(--accent-delta)))`                       |
| Surface modifiers (`.outline`, `.muted`)          | `keep`     | `src/base.css`      | Flip how elements and Components render their active semantic intent                                                                                           |
| Capped 7-step T-shirt tokens                      | `new`      | —                   | `--space-none`..`--space-2xl` (`0`..`3rem`), `--text-*`, `--radius-*` in `@layer theme`                                                                        |
| Accessibility baseline tokens & rules             | `new`      | —                   | Unified `:focus-visible` ring token, `prefers-reduced-motion` gating, `forced-colors` rules                                                                    |
| Numeric `--dim-*` token scale                     | `delete`   | `src/dimension.css` | Replaced by capped 7-step T-shirt spacing scale                                                                                                                |

### 1C. `@layer base` (Semantic HTML5 Elements & Native Primitives)

| Item                                                                                  | Status     | Current Source                  | Target / Notes                                                                                                                                                       |
| :------------------------------------------------------------------------------------ | :--------- | :------------------------------ | :------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Top-level page landmarks (`body > header/main/footer`)                                | `refactor` | `src/layout.css`                | Safe, minimal top-level landmark defaults; never hijack nested `<header>`/`<footer>`                                                                                 |
| Bare `<aside>` callout                                                                | `refactor` | `src/aside.css`                 | Gentle content callout style; remove `300px` fixed drawer sizing from bare `<aside>`                                                                                 |
| Prose & heading typography (`h1`–`h6`, `p`, `blockquote`)                             | `refactor` | `src/typo.css`, `src/base.css`  | Direct CSS properties (no `--font-size`/`--font-weight` leaks), fluid `clamp()`, `65ch` prose measure, `text-wrap: balance`/`pretty`                                 |
| Inline emphasis (`b`, `strong`, `em`, `abbr`, `mark`)                                 | `refactor` | `src/typo.css`                  | Keep current text color (remove forced brand violet and `h1 > strong` 2x jump)                                                                                       |
| Links (`a`)                                                                           | `keep`     | `src/link.css`                  | Wrap in `@layer base`, ensure `:focus-visible` ring                                                                                                                  |
| Lists (`ul`, `ol`, `dl`, `dt`, `dd`)                                                  | `refactor` | `src/list.css`                  | Keep semantic list/description-list styling; remove utility-creep list-style classes                                                                                 |
| Tables (`table`, `thead`, `tbody`, `tr`, `th`, `td`)                                  | `refactor` | `src/table.css`                 | Replace hardcoded `hsl(0, 0%, 95%)` with `var(--surface)`; remove duplicate `code` rule                                                                              |
| Code (`code`, `pre`, `kbd`, `samp`)                                                   | `keep`     | `src/code.css`                  | Wrap in `@layer base`                                                                                                                                                |
| Media (`img`, `svg`, `video`, `figure`, `figcaption`)                                 | `refactor` | `src/media.css`                 | Wrap in `@layer base`, add `<figure>`/`<figcaption>` rhythm                                                                                                          |
| Buttons (`button`, `[type="button" \| "submit" \| "reset"]`)                          | `refactor` | `src/button.css`                | Wrap in `@layer base`, lowercase `.xs`..`.xl` density, `--_*` private vars, `:focus-visible`                                                                         |
| Forms & inputs (`form`, `fieldset`, `legend`, `label`, `input`, `select`, `textarea`) | `refactor` | `src/input.css`, `src/form.css` | Theme-adaptive `mask-image` icons (`currentColor`), remove auto-pencil on `type="text"`, `:user-invalid` / `[aria-invalid="true"]` (drop `label[aria-errormessage]`) |
| Native `<details>` & `<summary>` (`<details name="...">`)                             | `new`      | —                               | Native accordion styling in `@layer base`                                                                                                                            |
| Native `<dialog>` & `[popover]`                                                       | `new`      | —                               | Top Layer modal/popover defaults with `prefers-reduced-motion`-gated transitions                                                                                     |
| Native `<progress>` & `<meter>`                                                       | `new`      | —                               | Theme-aware progress/meter styling consuming semantic intent context variables                                                                                       |
| Navigation (`nav`)                                                                    | `refactor` | `src/nav.css`                   | Minimal semantic `<nav>` list defaults in `@layer base` (distinct from Navbar Component)                                                                             |

### 1D. `@layer utilities` (Curated Escape-Hatch Utilities)

| Item                                                                                                                   | Status     | Current Source                                         | Target / Notes                                                                                                                                 |
| :--------------------------------------------------------------------------------------------------------------------- | :--------- | :----------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------- |
| Flex helpers (`.row`, `.column`, `.wrap`, `.wrap-reverse`, `.grow`)                                                    | `refactor` | `src/flex.css`                                         | Standard class selectors only (drop `<row>`, `<column>`, `<inline-row>`, `<inline-column>`); fix `wrap-reverse` typo; remove duplicate `.grid` |
| Intrinsic responsive `.grid` + `.col-span-full`                                                                        | `refactor` | `src/grid.css`                                         | Single `repeat(auto-fit, minmax(min(var(--grid-min, 16rem), 100%), 1fr))` primitive + `.col-span-full`                                         |
| Alignment helpers (`.items-*`, `.content-*`, `.justify-items-*`, `.place-items-*`, `.align-self-*`, `.justify-self-*`) | `refactor` | `src/flex.css`, `src/grid.css`                         | Unified container and item alignment helpers in `@layer utilities`                                                                             |
| Capped 7-step T-shirt spacing (`.gap-*`, `.p-*`, `.m-*`)                                                               | `refactor` | `src/spacing.css`                                      | All-sides only (`none`, `xs`, `sm`, `md`, `lg`, `xl`, `2xl` = `0`..`3rem`); no directional `.px-*`/`.py-*`/`.mx-*`/`.my-*`                     |
| Sizing helpers (`.w-full`, `.h-full`)                                                                                  | `refactor` | `src/size.css`                                         | Keep only `.w-full`, `.h-full`                                                                                                                 |
| Component density modifiers (`.xs`, `.sm`, `.md`, `.lg`, `.xl`)                                                        | `refactor` | `src/button.css`, `src/input.css`                      | Standard lowercase density modifiers                                                                                                           |
| Fixed non-responsive grid tracks & spans (`.grid-cols-1..12`, `.grid-rows-*`, `.col-span-1..4`, `.row-span-1..4`)      | `delete`   | `src/grid.css`                                         | Removed; use intrinsic `.grid` or Layer 3 Layouts                                                                                              |
| Multi-hundred-class spacing/size generators & `.container` / `.blog`                                                   | `delete`   | `src/spacing.css`, `src/size.css`, `src/container.css` | Removed; `.container` / `.blog` replaced by Layer 3 Layouts                                                                                    |

---

## Layer 2: Components (Imported v1 Bundle + Copy-Paste Recipes)

Components are reusable UI **Components** and ARIA controls not natively provided by HTML. They ship in a single v1 bundle (`no-more-css/components`, also in the default bundle) and as copy-pasteable `@layer components` recipes sourced directly from `src/components/`. Every recipe opens with `@layer reset, theme, base, layout, components, utilities;`.

| Component                                                                                | Status     | Current Source   | Target / Notes                                                                                                                             |
| :--------------------------------------------------------------------------------------- | :--------- | :--------------- | :----------------------------------------------------------------------------------------------------------------------------------------- |
| **Card** (`.card`)                                                                       | `refactor` | `src/card.css`   | Drop `<card>` tag; padded by default; clean header/footer/full-bleed media; remove `--tw-*` variables                                      |
| **Alert** (`[role="alert"]`)                                                             | `new`      | —                | Semantic callout consuming `.primary`..`.disabled`, `.outline`, `.muted`                                                                   |
| **Badge** (`.badge`)                                                                     | `new`      | —                | Drop `<badge>` tag; compact pill/label consuming semantic intents and surface modifiers                                                    |
| **Switch** (`input[type="checkbox"][role="switch"]`)                                     | `refactor` | `src/switch.css` | Wrap in `@layer components`, `--_*` private vars, `:focus-visible`, `forced-colors`                                                        |
| **Navbar** (`.navbar`)                                                                   | `refactor` | `src/nav.css`    | Responsive top navigation bar **Component** in `@layer components`                                                                         |
| **Drawer** (`[popover]`, `<dialog>`)                                                     | `refactor` | `src/aside.css`  | Replace hidden `<input type="checkbox">` drawer hack with native Top Layer `[popover]` / `<dialog>` drawer                                 |
| **Tabs** (`[role="tablist"]`, `[role="tab"][aria-selected="true"]`, `[role="tabpanel"]`) | `refactor` | `src/tabs.css`   | Replace ARIA-invalid `<input type="radio">` inside `role="tab"` and `:nth-of-type()` hacks with clean ARIA state styling (zero JS runtime) |

---

## Layer 3: Layouts (Copy-Paste Only, Never Imported)

Layouts are real-world page structures built from semantic HTML landmarks (`<header>`, `<nav>`, `<main>`, `<aside>`, `<footer>`) and modern Flex, Grid, Subgrid, and Container Queries wrapped in `@layer layout` with the idempotent layer order header. They are **never** imported from npm.

| Layout                     | Status | Current Source                   | Target / Notes                                                                                  |
| :------------------------- | :----- | :------------------------------- | :---------------------------------------------------------------------------------------------- |
| **Three-Panel Workspace**  | `new`  | —                                | Page **Layout** with top header, collapsible/side nav, main workspace, and inspector aside      |
| **Left / Right Sidebar**   | `new`  | `src/layout.css` (supersedes)    | Responsive two-column page layout collapsing cleanly on narrow viewports                        |
| **Centered Prose / Docs**  | `new`  | `src/container.css` (supersedes) | Comfortable `65ch` reading measure with optional table-of-contents aside                        |
| **Sticky Header & Footer** | `new`  | `src/layout.css` (supersedes)    | Full-viewport `min-height: 100dvh` page structure with sticky header and bottom-anchored footer |
| **Split-Screen**           | `new`  | —                                | 50/50 hero, auth, or comparison split collapsing vertically on small screens                    |
| **Dashboard Bento Grid**   | `new`  | —                                | Container-query / subgrid bento layout for mixed-span cards                                     |

---

## Layer 4: Teaching Layer (Vertical Across Core, Components, and Layouts)

The Teaching layer runs vertically across all three horizontal layers to teach idiomatic Baseline 2024+ CSS.

| Teaching Artifact                                                         | Status | Current Source        | Target / Notes                                                                                                  |
| :------------------------------------------------------------------------ | :----- | :-------------------- | :-------------------------------------------------------------------------------------------------------------- |
| **Source-as-textbook CSS comments**                                       | `new`  | `src/*.css` (partial) | Clear, concise comments in Core and Component native CSS explaining non-obvious modern CSS decisions            |
| **CSS Anatomy: Cascade Layers & Idempotent Headers**                      | `new`  | —                     | Explains `@layer reset, theme, base, layout, components, utilities;` and why copy-paste recipes repeat it       |
| **CSS Anatomy: `light-dark()`, `color-scheme` & Derived Override Tokens** | `new`  | —                     | Explains `color-mix(in oklch, ...)` point-of-use fallback vs. `:root` declaration clamping                      |
| **CSS Anatomy: Intrinsic `.grid` & Container Queries**                    | `new`  | —                     | Explains `min(var(--grid-min, 16rem), 100%)` and `@container` vs. fixed `.grid-cols-*`                          |
| **CSS Anatomy: Top Layer vs. `z-index` Wars**                             | `new`  | —                     | Explains native `[popover]`, `<dialog>`, and `<details name="...">` vs. checkbox hacks and `z-index` stacks     |
| **CSS Anatomy: Accessible ARIA State Styling**                            | `new`  | —                     | Explains `[role="tab"][aria-selected="true"]` vs. ARIA-invalid radio-inside-tab hacks                           |
| **Guide: Breaking Out Cleanly**                                           | `new`  | —                     | Shows unlayered CSS overrides, scoping overrides cleanly, Astro scoped/global styles, and owning copied recipes |
