# Product & Architecture Discovery (`no-more-css`)

> **Status**: Active Discovery & v1.0 Alignment  
> **Guiding North Star**: _"Less is more. Achieve 80% of the UI in 20% of the time and code. Support clean, readable, maintainable markup. Never get in the developer's way, and make extending or breaking out of the framework effortless."_

---

## 1. Problem Statement & Market Gap

Modern CSS workflows force developers into an uncomfortable binary:

1. **Atomic Utility Frameworks (Tailwind)**: Maximum flexibility, but every component becomes a 15–25 class string inside HTML, requiring component wrappers or build pipelines just to keep markup readable.
2. **Classless / Minimal Resets (Pico CSS, Water.css, Milligram)**: Great for a single Markdown page, but developers hit a wall within hours when they need 2D app layouts, flexbox/grid alignment, composable status variants, or interactive UI widgets.

**No More\* CSS** occupies the middle ground enabled by 2024–2026 baseline CSS (`@layer`, `oklch(from ...)`, `:has()`, native nesting, `<dialog>`, `[popover]`):

- **90% Semantic HTML5, ARIA roles, and custom layout tags (`<row>`, `<column>`, `<card>`)**
- **10% Composable escape-hatch modifiers (`.primary`, `.danger`, `.outline`, `.gap-4`, `.p-4`)**

---

## 2. Settled Design Decisions

| Decision Area                  | Settled Direction                                                                                                                                                                                                                                       | Rationale                                                                                                                                                                                          |
| :----------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **1. Core Identity**           | **90% HTML/ARIA + custom tags, 10% utilities**                                                                                                                                                                                                          | Eliminates both external `.css` boilerplate and 20-class utility soup while still handling real app layouts.                                                                                       |
| **2. Target Audience**         | **1st**: Web apps, dashboards, docs, prototypes<br>**2nd**: Content/SSR pages<br>**3rd**: Design-system customizers                                                                                                                                     | Layering (`@layer`) lets us serve all three without conflict: `base` handles content/prose, `layout` + `components` handle apps, `theme` handles customization.                                    |
| **3. Custom Tags vs. Classes** | **Dual-Selector Ergonomics** (`row, .row`, `column, .column`, `card, .card`, `badge, .badge`)                                                                                                                                                           | Gives rapid prototypers expressive custom tags (`<row>`, `<card>`) while guaranteeing 100% compatibility with strict HTML5 validators and JSX/SSR tools.                                           |
| **4. Zero-JS Interactivity**   | **Dual-Trigger Zero-JS** (`:has(input:checked)` + `[aria-selected]`/`[aria-expanded]`) + native HTML5 (`<details>`, `<dialog>`, `[popover]`)                                                                                                            | Works with 0 KB JS in static HTML while allowing HTMX/Astro/React apps to drive state via standard ARIA attributes.                                                                                |
| **5. Sizing & Spacing Scales** | **Domain-Specific Scales**:<br>• **Numeric (`--dim-0`..`--dim-16`)** for spacing, gaps, padding, margin<br>• **T-Shirt (`xs`..`xl`)** for harmonic typography (`--text-*`), clamped radius (`--radius-*`), and composite component sizes (`.xs`..`.xl`) | Typography is exponential, border-radius is clamped to 6 steps, component density scales ~15–35%, and layout spacing works best on a base-`0.25rem` numeric progression.                           |
| **6. Color & Variants**        | **Universal Context-Variable Pattern** (`.primary`, `.danger`, `.surface`, etc. set `--background-color`, `--foreground-color`, and `oklch(from ...)` `--background-color-accent`; `.outline` and `.muted` flip rendering)                              | One semantic class themes any component (`button`, `card`, `input`, `switch`, `badge`, `[role="alert"]`) without `.btn-*` / `.badge-*` class multiplication.                                       |
| **7. Build & Specificity**     | **100% Native CSS + Strict `@layer` Order** (`reset, theme, base, layout, components, utilities`), bundled via LightningCSS; **drop Sass (`scss`)**                                                                                                     | Native CSS now has nesting and variables; strict `@layer` wrapping eliminates all `!important` and ensures user CSS always wins.                                                                   |
| **8. Raw Element Defaults**    | **Un-surprising, Theme-Safe Defaults**                                                                                                                                                                                                                  | Auto-icons only on specific semantic inputs (`search`, `tel`, `url`, `password`, validation alert—never plain `type="text"`) using `mask-image`; neutral `<b>`/`<em>`; padded `<card>` by default. |
| **9. v1.0 Component Scope**    | **Complete Native HTML5 + Core ARIA Widgets**                                                                                                                                                                                                           | Add standalone `<details>`/`<summary>`, `<dialog>`, `[popover]`, `<progress>`, `<meter>`, `<badge>`/`.badge`, and `[role="alert"]` callouts.                                                       |

---

## 3. Honest Assessment: Strengths vs. The 4 Architectural Traps

To stay true to **"Less is more, 80% in 20%, don't get in the developer's way"**, we must actively guard against four architectural traps identified during the codebase audit:

### What Makes the Vision Shine (Core Strengths)

1. **Effortless Breakout via `@layer`**: Because 100% of the framework sits inside `@layer`, _any_ unlayered CSS rule written by a developer (`button.custom { ... }`) automatically overrides the framework without specificity battles or `!important`.
2. **Combinatorial Leverage**: 8 semantic intent classes × 2 surface modifiers (`.outline`, `.muted`) × 5 component sizes (`.xs`..`.xl`) = **80 component variations from just 15 CSS classes**.
3. **Self-Documenting Layout Markup**: `<row class="items-center content-between gap-4">` is immediately legible compared to `<div class="flex flex-row items-center justify-between gap-4">`.

---

### ⚠️ The 4 Traps to Eliminate

#### Trap 1: Over-Styling Bare Structural HTML Tags ("Fighting the Framework")

- **Finding in `src/`**:
  - [src/aside.css](file:///Users/tristan/Workspace/no-more-css/src/aside.css) styles every `<aside>` as a `300px` full-height collapsible sidebar (`width: 300px; height: 100%;`) and chains deep descendant selectors like `aside details nav ul li a` (specificity `0,0,6`).
  - [src/layout.css](file:///Users/tristan/Workspace/no-more-css/src/layout.css) forces `body > header` and `body > footer` into specific flex directions and paddings.
  - [src/typo.css](file:///Users/tristan/Workspace/no-more-css/src/typo.css) colors every `<b>`, `<em>`, `<abbr>` violet (`var(--secondary)`) and doubles the font size of `h1 > strong`.
- **Why it violates the vision**: In HTML5, `<aside>` is also used inside articles for sidebars/callouts; `<header>` and `<footer>` are used inside cards and sections. When a bare tag has heavy structural layout opinions, developers have to fight the framework to reset it.
- **Design Rule**: Keep bare HTML tags safe everywhere in the DOM. Scope app-shell collapsible drawer behavior to `body > aside`, `aside.drawer`, or `<drawer>`, and keep descendant selector depth flat (use `:where()` inside layers when needed to keep specificity near zero).

#### Trap 2: The "Clever `:has()` Markup Trap"

- **Finding in `src/`**:
  - [src/tabs.css](file:///Users/tristan/Workspace/no-more-css/src/tabs.css) relies on adjacent sibling combinators (`[role="tab"]:has(input:checked) + [role="tabpanel"]`) with `order: -1` on tabs. This forces developers to interleave `<label role="tab">` and `<div role="tabpanel">` pairs in the DOM and nest hidden `<input type="radio">` tags inside every tab.
- **Why it violates the vision**: Interleaved tab/panel markup is unnatural to write, hard to loop over in templating engines, and non-standard for ARIA when transitioning to HTMX/Astro/React.
- **Design Rule**: Support clean, readable markup first:
  1. Support standard `[role="tab"][aria-selected="true"]` and `[role="tabpanel"]` (without requiring interleaved DOM nodes).
  2. For pure-CSS zero-JS tabs, also support positional `:has()` matching (e.g., `:has([role="tab"]:nth-of-type(1) input:checked) [role="tabpanel"]:nth-of-type(1)`) so tabs can live together in a tablist and panels can live together cleanly.

#### Trap 3: Utility Creep (Trying to Be Half-Tailwind)

- **Finding in `src/`**:
  - [src/spacing.scss](file:///Users/tristan/Workspace/no-more-css/src/spacing.scss) generates 15 steps (`6xs`..`6xl`) for margin, padding, width, height, font-size, border-radius, gap, line-height, and letter-spacing (creating classes like `.font-6xs` = `2px` and `.line-6xl` = `line-height: 8`).
  - [src/size.scss](file:///Users/tristan/Workspace/no-more-css/src/size.scss) generates `.w-0`..`.w-64` and `.h-0`..`.h-64`.
  - [src/list.css](file:///Users/tristan/Workspace/no-more-css/src/list.css) generates `.lower-roman`, `.upper-alpha`, `.square`, etc., duplicated on both `ul/ol` and `li`.
- **Why it violates the vision**: You cannot beat Tailwind at being Tailwind. Every low-frequency utility class bloats the stylesheet and documentation while undermining the "No More CSS" philosophy.
- **Design Rule (The 80/20 Utility Boundary)**:
  - **Keep**: Flex/Grid layout (`row`, `column`, `.grid`, `.grid-cols-1..6/12/auto/fit/fill`, `.col-span-*`, `.items-*`, `.content-*`, `.wrap`, `.grow`), 8-step numeric spacing (`.gap-*`, `.p-*`, `.m-*`), semantic intents (`.primary`..`.disabled`, `.outline`, `.muted`), and 5-step sizing/radius (`.xs`..`.xl`, `.w-full`, `.h-full`).
  - **Cut**: Delete `src/spacing.scss` and `src/size.scss` multi-hundred-class generators and rare one-off CSS property wrappers. When a developer needs `list-style: lower-roman` or `width: 14rem`, they write CSS.

#### Trap 4: Inherited CSS Custom Property Collisions

- **Finding in `src/`**:
  - Components use generic custom property names like `--font-size`, `--font-weight`, `--height`, `--color`, `--border` on parent elements ([src/base.css](file:///Users/tristan/Workspace/no-more-css/src/base.css#L76-L104), [src/typo.css](file:///Users/tristan/Workspace/no-more-css/src/typo.css#L25-L43), [src/button.css](file:///Users/tristan/Workspace/no-more-css/src/button.css#L12-L16)).
- **Why it violates the vision**: Because CSS variables inherit by default, setting `--font-size: var(--text-4xl)` on `<h1>` causes any child component inside `<h1>` (like a `<button>` or `<badge>` that reads `var(--font-size)`) to accidentally inherit the heading's `4xl` font size unless overridden.
- **Design Rule**:
  - Only **semantic context variables** (`--background-color`, `--foreground-color`, `--background-color-accent`, `--background-color-muted`) are meant to cascade into children.
  - Component-internal sizing variables should either be registered with `@property` (`inherits: false`) or applied directly to CSS properties inside low-specificity `@layer base` / `@layer components` rules so they never leak into child components.

---

## 4. Current Codebase Audit & V1 Execution Checklist

### Phase 1: Foundation & Layer Cleanup

- [ ] **Convert entry point to 100% native CSS**: Replace `src/all.scss`, `src/spacing.scss`, `src/dimension.scss`, `src/size.scss`, and `src/utilities.scss` with native CSS modules bundled by LightningCSS, and update [package.json](file:///Users/tristan/Workspace/no-more-css/package.json) (`description`, `main`, `exports`, and build scripts).
- [ ] **Enforce `@layer` across all files**: Declare `@layer reset, theme, base, layout, components, utilities;` at the very top of the entry stylesheet and wrap all 20+ CSS files in their respective layer. Remove all `!important` declarations.
- [ ] **Prevent variable inheritance leaks**: Register non-inheriting component variables with `@property` (`inherits: false`) or apply properties directly on `h1`–`h6` so `--font-size` and `--font-weight` don't leak into nested badges/buttons.
- [ ] **Fix baseline layout & selector bugs**:
  - [src/style.css](file:///Users/tristan/Workspace/no-more-css/src/style.css): Replace `body { width: 100vw; overflow-x: hidden; }` (which causes scrollbar width issues and breaks `position: sticky`) with `min-height: 100dvh; margin: 0;`.
  - [src/flex.css](file:///Users/tristan/Workspace/no-more-css/src/flex.css): Fix typo `wrap-reverse` -> `.wrap-reverse`, and remove duplicate `.grid` rule that conflicts with [src/grid.css](file:///Users/tristan/Workspace/no-more-css/src/grid.css).
  - [src/table.css](file:///Users/tristan/Workspace/no-more-css/src/table.css): Replace hardcoded light-mode `hsl(0, 0%, 95%)` on `table.striped` with theme-aware `var(--surface)`, and remove the duplicate `code` rule at the bottom of `table.css`.

### Phase 2: Token & Scale Unification

- [ ] **Audit and replace all undefined legacy tokens**:
  - Replace `--fg` -> `--background-content` (or context `--foreground-color`)
  - Replace `--bg` -> `--background` (or context `--background-color`)
  - Add `--background-content-muted` to `:root` light mode in [src/theme.css](file:///Users/tristan/Workspace/no-more-css/src/theme.css)
  - Replace `--primary-hover`, `--secondary-hover`, `--warning-accent` with `oklch(from ...)` context variables (`--background-color-accent`, `--background-color-muted`).
- [ ] **Fix OKLCH `--accent-delta` clipping on dark surfaces**: Ensure hover lightness shifts remain visible on both very dark tokens (e.g., `--grey-900` where subtracting `0.2` clamps to black) and light tokens across `:root` and `[data-theme="dark"]`.
- [ ] **Implement the split Numeric vs. T-Shirt scales**:
  - Numeric `--dim-0`..`--dim-16` (`0`, `0.25rem`, `0.5rem`, `0.75rem`, `1rem`, `1.5rem`, `2rem`, `3rem`, `4rem`) + `.gap-*`, `.p-*`, `.m-*`.
  - Harmonic `--text-xs`..`--text-4xl` in `base.css`.
  - Clamped `--radius-none`, `--radius-sm`, `--radius`, `--radius-lg`, `--radius-xl`, `--radius-full`.
  - Lowercase `.xs`, `.sm`, `.lg`, `.xl` component size modifiers (replacing `.XS`, `.S`, `.L`, `.XL` in `button.css`).

### Phase 3: "Don't Get in the Way" Component Refactoring

- [ ] **Decouple `.primary` / `.danger` context variables from forced solid backgrounds**: Let components consume `--background-color` / `--foreground-color` appropriately, and provide `.surface` / `.muted` / `.outline` modifiers.
- [ ] **Clean up `input.css` & SVG icons**:
  - Remove the automatic pencil icon from plain `input[type="text"]` (keep auto-icons on `search`, `tel`, `url`, `password`, and invalid states, plus provide an easy way to disable or customize via `--icon: none`).
  - Switch SVG data-URI icons from `background-image` to CSS `mask-image` + `background-color: currentColor` so icons automatically adapt to dark mode.
- [ ] **Clean up `typo.css`**: Keep `b`, `strong`, `em` in current text color by default; remove the `2x` font-size jump on `h1 > strong`.
- [ ] **Clean up `card.css`**: Support `card, .card`, provide default internal padding without requiring `<main>`, handle full-bleed child `<pre>`/`<img>`, and remove leftover `--tw-*` variables.
- [ ] **Clean up `aside.css` & `tabs.css`**:
  - Scope collapsible drawer styles so bare `<aside>` inside content isn't forced to `width: 300px; height: 100%`.
  - Replace `display: none` on `aside > input[type="checkbox"]` with visually-hidden focusable styles and `:has(input:focus-visible)` focus rings.
  - Support both grouped and interleaved `[role="tablist"]` markup + `[aria-selected="true"]`.

### Phase 4: Complete v1 HTML5 + ARIA Component Set & Docs

- [ ] Standalone `<details>` & `<summary>` accordion styling (including `<details name="...">` groups).
- [ ] Native `<dialog>` and `[popover]` modal/dropdown styling with backdrop transitions.
- [ ] Native `<progress>` and `<meter>` styling consuming `--background-color` context tokens.
- [ ] `<badge>` / `.badge` and `[role="alert"]` callout components powered by `.primary`..`.danger`, `.outline`, and `.muted`.
- [ ] Update [docs/src/pages/index.astro](file:///Users/tristan/Workspace/no-more-css/docs/src/pages/index.astro) to explain the `*` in `No More* CSS` and showcase the 80/20 philosophy with side-by-side HTML previews.
