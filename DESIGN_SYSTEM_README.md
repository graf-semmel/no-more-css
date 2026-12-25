# Design System Architecture

This document defines the technical architecture for **No More CSS**: the **3+1 layered architecture**, `@layer` cascade ordering, the `light-dark()` + `color-mix(in oklch, ...)` theming engine, **Derived override tokens**, the unified T-shirt scale, and Baseline 2024+ selector conventions.

For canonical vocabulary, see [`GLOSSARY.md`](GLOSSARY.md). For the per-layer item inventory, see [`CATALOG.md`](CATALOG.md).

---

## 1. The 3+1 Layered Architecture & CSS Cascade Layers (`@layer`)

Every rule in **Core**, **Components**, and **Layouts** belongs to one of six explicit cascade layers, declared in order of ascending precedence at the top of every entry point and copy-paste recipe:

```css
@layer reset, theme, base, layout, components, utilities;
```

1. **`reset`** _(Core)_: Box-sizing, `min-height: 100dvh`, document defaults, media normalization (keeping inline `<svg>` inline).
2. **`theme`** _(Core)_: Minimal public semantic tokens (`light-dark()`), `:root { color-scheme: light dark; }`, `[data-theme="light" | "dark"]`, `--page-width`, `--link`, accessibility baseline tokens, and capped 7-step T-shirt scale tokens.
3. **`base`** _(Core)_: Standard HTML5 semantic elements, classless top-level landmark framing (`body > header/main/footer`), contextual `<nav>`, scoped `<aside>` callouts (`main`/`article`), single-element semantic/ARIA form and action primitives (`input[type="checkbox"][role="switch"]`, `a[role="button"]`, `[role="group"]`, indeterminate `<progress>`), and native `<details>`, `<dialog>`, `[popover]`, `<progress>`, and `<meter>`.
4. **`layout`** _(Layouts — copy-paste only)_: Real-world page structures using semantic HTML landmarks and modern Flex, Grid, Subgrid, and Container Queries. Never distributed as an imported library stylesheet. Overrides **Core**'s classless landmark framing cleanly via cascade layer precedence.
5. **`components`** _(Components — v1 bundle + copy-paste recipes)_: Multi-part reusable UI patterns and stateful ARIA controls not natively provided by HTML (`.card`, `[role="alert"]`, `.badge`, `[popover]`/`<dialog>` Drawer, ARIA Tabs).
6. **`utilities`** _(Core)_: **Semantic intent** / **Surface modifier** classes, curated escape-hatch layout, alignment, spacing, sizing, accessibility (`.visually-hidden`), interactive control density modifiers (`.xs`..`.xl`), and `[hidden] { display: none; }` placed last so it always beats flex/grid utilities without `!important`.

> **Rules**:
>
> - Never leave framework rules unlayered and never use `!important`.
> - Every copy-paste **Component** and **Layout** recipe must open with the idempotent `@layer reset, theme, base, layout, components, utilities;` header so pasting it before **Core** loads never inverts cascade priority.
> - Build 100% native Baseline 2024+ CSS via LightningCSS (zero Sass).

---

## 2. Color System, Theming Engine & Derived Override Tokens (ADR 0003)

### A. Minimal Public Theme Tokens & `light-dark()`

**Core** exposes a minimal, high-leverage set of public semantic tokens in `@layer theme`:

- **Brand & Status**: `--primary` (neutral monochrome), `--secondary`, `--success`, `--danger`, `--warning`, `--info` with explicit WCAG-safe contrast pairs (`--primary-content`, `--secondary-content`, etc.—no lightness-threshold contrast math).
- **Links**: `--link` (defaulting to `var(--info)`) decoupled from `--primary` so inline links stay clearly distinguishable on monochrome brands, paired with an unset `--link-hover` **Derived override token**. Setting `--link: var(--primary)` on `:root` or a subtree opts into brand-colored links.
- **Surfaces & Canvas**: `--background`, `--background-content`, `--background-content-muted`, `--surface`, `--surface-content`, `--disabled`, `--disabled-content`.
- **Framing, Typography, Radius & Focus**: `--page-width`, `--font-sans`, `--font-mono`, `--radius`, `--focus-ring`.

`:root` defaults to `color-scheme: light dark;` and defines color tokens using CSS `light-dark()`. Explicit `[data-theme="light"]` and `[data-theme="dark"]` selectors override `color-scheme` on both `<html>` and any nested subtree.

The 18-hue OKLCH palette (`src/colors.css`) is **excluded from Core** and published as an optional separate entry point (`no-more-css/colors`).

### B. Derived Override Tokens & `color-mix(in oklch, ...)`

**Derived override tokens** (such as `--primary-hover`, `--primary-muted`, `--link-hover`, `--background-color-hover`, or `--background-color-muted`) are **left unset on `:root`** and evaluated at point of use via fallback:

```css
/* Evaluated at point of use so root and subtree overrides recompute automatically */
background-color: var(
  --background-color-hover,
  color-mix(
    in oklch,
    var(--background-color, var(--primary)) 85%,
    var(--foreground-color, var(--primary-content))
  )
);
```

- Overriding a base token (`--primary`, `--link`, or `--background-color`) on `:root` or any nested subtree automatically recomputes hover and muted states without clamping dark brand surfaces to black.
- Hover derivations (`--link-hover`, `.outline:hover`, and solid button hover) use perceptually uniform `color-mix(in oklch, ...)`. `.muted` and `.muted:hover` use Cartesian `color-mix(in oklab, ...)` so mixing chromatic **Semantic intents** with neutral backgrounds (`--background`, `--background-content`) does not cause polar hue rotation (such as green rotating toward pink or blue).
- Setting a **Derived override token** anywhere grants full manual control.

### C. Universal Semantic Intents & Surface Modifiers

**Semantic intent** classes (`.primary`, `.secondary`, `.success`, `.danger`, `.warning`, `.info`, `.surface`, `.disabled`) set local `--background-color` and `--foreground-color` context variables on any element:

| Semantic Intent                    | `--background-color` | `--foreground-color`       |
| :--------------------------------- | :------------------- | :------------------------- |
| `.primary` _(default on `button`)_ | `var(--primary)`     | `var(--primary-content)`   |
| `.secondary`                       | `var(--secondary)`   | `var(--secondary-content)` |
| `.success`                         | `var(--success)`     | `var(--success-content)`   |
| `.danger`                          | `var(--danger)`      | `var(--danger-content)`    |
| `.warning`                         | `var(--warning)`     | `var(--warning-content)`   |
| `.info`                            | `var(--info)`        | `var(--info-content)`      |
| `.surface`                         | `var(--surface)`     | `var(--surface-content)`   |
| `.disabled`                        | `var(--disabled)`    | `var(--disabled-content)`  |

**Surface modifiers** (`.outline`, `.muted`) flip how elements and **Components** render their active **Semantic intent** without component-specific color class multiplication. `.outline` sets `background-color`, `color`, `border-style`, and `border-color` without shorthand `border` overwriting asymmetric border widths (such as `[role="alert"]`'s `4px` start border).

---

## 3. Unified Capped 7-Step T-Shirt Scale & Intrinsic Grid

**No More CSS** standardizes on a single capped 7-step T-shirt vocabulary (`none`, `xs`, `sm`, `md`, `lg`, `xl`, `2xl`) across all scaling domains, with each domain using its own perceptual curve underneath:

1. **Spacing (`--space-*`)**: Concrete tokens (`none`: `0`, `xs`: `0.25rem`, `sm`: `0.5rem`, `md`: `1rem`, `lg`: `1.5rem`, `xl`: `2rem`, `2xl`: `3rem`) exposed as all-sides utilities (`.gap-*`, `.p-*`, `.m-*`) with no directional spacing utility proliferation (no `.px-*`/`.py-*`/`.mx-*`/`.my-*`) and no numeric `--dim-*` scale.
2. **Typography (`--text-*`)**: Fluidly clamped heading sizes (`clamp()`), `text-wrap: balance` / `text-wrap: pretty`, and `:first-child` headings with zero top margin. Prose shares the coherent `--page-width` column measure with neighboring lists, tables, and headings.
3. **Border Radius (`--radius-*`)**: Clamped curve from `0` to `9999px`.
4. **Component Density (`.xs`, `.sm`, `.md`, `.lg`, `.xl`)**: Composite modifiers scoped to interactive controls (`button`, `a[role="button"]`, `input`, `select`, `textarea`) that proportionally adjust height, padding, and control-appropriate font sizes (`0.75rem`–`1.125rem`).

### Layout Utilities in Core

- **Flex**: `.row`, `.column`, `.wrap`, `.wrap-reverse`, `.grow`.
- **Intrinsic Grid**: Single `.grid` primitive (`repeat(auto-fit, minmax(min(var(--grid-min, 16rem), 100%), 1fr))`) plus `.col-span-full`. Fixed non-responsive grid classes (`.grid-cols-1..12`, `.grid-rows-*`, `.col-span-1..4`) are excluded.
- **Alignment (15 essentials)**: `.items-start`, `.items-center`, `.items-end`, `.items-baseline`, `.items-stretch`, `.justify-start`, `.justify-center`, `.justify-end`, `.justify-between`, `.justify-around`, `.justify-evenly`, `.place-items-center`, `.self-start`, `.self-center`, `.self-end`.
- **Sizing & Visibility**: `.w-full`, `.h-full`, `.visually-hidden`, and trailing `[hidden] { display: none; }` protection.

---

## 4. Selector, Interactivity & Variable Isolation Conventions (ADR 0002 & 0004)

1. **Standard HTML5 & Class Selectors Only**:
   - Use standard class selectors (`.row`, `.column`, `.card`, `.badge`) on valid HTML5 elements. Hyphen-less custom HTML tags (`<row>`, `<column>`, `<card>`, `<badge>`) are prohibited.
2. **Baseline 2024+ Native Interactivity & ARIA State**:
   - Use native `[popover]`, `<dialog>`, and `<details name="...">` for overlays, drawers, modals, dropdowns, and exclusive accordions—never hidden `<input type="checkbox">` drawer hacks.
   - Dimmed, blurred modal `::backdrop` applies only to `<dialog>`; `[popover]::backdrop` remains transparent/non-modal by default.
   - Style standard ARIA attributes (`[role="tablist"]`, `[role="tab"][aria-selected="true"]`, `[role="tabpanel"]`) for Tabs—never ARIA-invalid `<input type="radio">` inside `role="tab"` or hardcoded `:nth-of-type()` hacks.
3. **Variable Isolation (No Global `@property` Hijacking)**:
   - Only **Semantic intent** context variables (`--background-color`, `--foreground-color`, and **Derived override tokens**) cascade into children.
   - Base typography (`h1`–`h6`) sets CSS properties directly so heading sizes never leak into nested buttons or badges.
   - **Component**-internal non-cascading variables use private `--_*` prefixes—never globally register generic names (`--font-size`, `--height`) with `@property`.
4. **Safe Bare HTML Tags & Low Specificity**:
   - Bare structural tags (`<aside>`, `<header>`, `<footer>`, `<section>`) remain safe anywhere in the DOM. Top-level landmarks (`body > header`, `body > main`, `body > footer`) are centered within `--page-width`, `<nav>` adapts contextually (horizontal in `<header>`, stacked vertically in `<footer>`/`<aside>`/default), and `<aside>` callout chrome is scoped to content contexts (`main aside`, `article aside`) so top-level `body > aside` sidebars remain neutral for **Layouts**.
5. **Accessibility & Markup-Agnostic Forms**:
   - Unified `:focus-visible` focus rings on all interactive elements (never triggered on mouse click).
   - `prefers-reduced-motion` gating for smooth scrolling, transitions, and indeterminate `<progress>`; `forced-colors` resilience across borders and icons.
   - Semantic form validation via `:user-invalid` and `[aria-invalid="true"]` (`--danger`), plus explicit `[aria-invalid="false"]` (`--success`), deliberately excluding automatic `:user-valid`.
   - Both wrapped `<label>` and sibling `<label for>` markup work consistently without auto-injected decorative icons on text/email/password/tel/url/number fields; `<select>` renders its dropdown indicator directly on `<select>`.
