# Design System Architecture

This document defines the technical architecture for **No More CSS**: the **3+1 layered architecture**, `@layer` cascade ordering, the `light-dark()` + `color-mix(in oklch, ...)` theming engine, **Derived override tokens**, the unified T-shirt scale, and Baseline 2024+ selector conventions.

For canonical vocabulary, see [`GLOSSARY.md`](GLOSSARY.md). For the per-layer item inventory, see [`CATALOG.md`](CATALOG.md).

---

## 1. The 3+1 Layered Architecture & CSS Cascade Layers (`@layer`)

Every rule in **Core**, **Components**, and **Layouts** belongs to one of six explicit cascade layers, declared in order of ascending precedence at the top of every entry point and copy-paste recipe:

```css
@layer reset, theme, base, layout, components, utilities;
```

1. **`reset`** _(Core)_: Box-sizing, `min-height: 100dvh`, document defaults, media normalization.
2. **`theme`** _(Core)_: Minimal public semantic tokens (`light-dark()`), `:root { color-scheme: light dark; }`, `[data-theme="light" | "dark"]`, accessibility baseline tokens, and capped 7-step T-shirt scale tokens.
3. **`base`** _(Core)_: Standard HTML5 semantic elements, safe top-level landmarks (`body > header/main/footer`), subtle bare `<aside>` callout, native primitives (`<form>`, `<table>`, `<details>`, `<dialog>`, `[popover]`, `<progress>`, `<meter>`), and **Semantic intent** / **Surface modifier** mappings.
4. **`layout`** _(Layouts — copy-paste only)_: Real-world page structures using semantic HTML landmarks and modern Flex, Grid, Subgrid, and Container Queries. Never distributed as an imported library stylesheet.
5. **`components`** _(Components — v1 bundle + copy-paste recipes)_: Reusable UI **Components** and ARIA controls not natively provided by HTML (`.card`, `[role="alert"]`, `.badge`, `input[type="checkbox"][role="switch"]`, `.navbar`, `[popover]`/`<dialog>` Drawer, ARIA Tabs).
6. **`utilities`** _(Core)_: Curated escape-hatch layout, alignment, spacing, sizing, and density helpers (`.row`, `.column`, `.grid`, `.items-*`, `.gap-*`, `.p-*`, `.m-*`, `.w-full`, `.h-full`, `.xs`..`.xl`).

> **Rules**:
>
> - Never leave framework rules unlayered and never use `!important`.
> - Every copy-paste **Component** and **Layout** recipe must open with the idempotent `@layer reset, theme, base, layout, components, utilities;` header so pasting it before **Core** loads never inverts cascade priority.
> - Build 100% native Baseline 2024+ CSS via LightningCSS (zero Sass).

---

## 2. Color System, Theming Engine & Derived Override Tokens (ADR 0003)

### A. Minimal Public Theme Tokens & `light-dark()`

**Core** exposes a minimal, high-leverage set of public semantic tokens in `@layer theme`:

- **Brand & Status**: `--primary`, `--secondary`, `--success`, `--danger`, `--warning`, `--info` with explicit WCAG-safe contrast pairs (`--primary-content`, `--secondary-content`, etc.—no lightness-threshold contrast math).
- **Surfaces & Canvas**: `--background`, `--background-content`, `--background-content-muted`, `--surface`, `--surface-content`, `--disabled`, `--disabled-content`.
- **Typography, Radius & Focus**: `--font-sans`, `--font-mono`, `--radius`, `--focus-ring`.

`:root` defaults to `color-scheme: light dark;` and defines color tokens using CSS `light-dark()`. Explicit `[data-theme="light"]` and `[data-theme="dark"]` selectors override `color-scheme` on both `<html>` and any nested subtree.

The 18-hue OKLCH palette (`src/colors.css`) is **excluded from Core** and published as an optional separate entry point (`no-more-css/colors`).

### B. Derived Override Tokens & `color-mix(in oklch, ...)`

**Derived override tokens** (such as `--primary-hover`, `--primary-muted`, `--background-color-hover`, or `--background-color-muted`) are **left unset on `:root`** and evaluated at point of use via fallback:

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

- Overriding a base token (`--primary` or `--background-color`) on `:root` or any nested subtree automatically recomputes hover and muted states in perceptually uniform OKLCH space without clamping dark brand surfaces to black.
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

**Surface modifiers** (`.outline`, `.muted`) flip how elements and **Components** render their active **Semantic intent** without component-specific color class multiplication.

---

## 3. Unified Capped 7-Step T-Shirt Scale & Intrinsic Grid

**No More CSS** standardizes on a single capped 7-step T-shirt vocabulary (`none`, `xs`, `sm`, `md`, `lg`, `xl`, `2xl`) across all scaling domains, with each domain using its own perceptual curve underneath:

1. **Spacing (`--space-*`)**: Concrete tokens (`none`: `0`, `xs`: `0.25rem`, `sm`: `0.5rem`, `md`: `1rem`, `lg`: `1.5rem`, `xl`: `2rem`, `2xl`: `3rem`) exposed as all-sides utilities (`.gap-*`, `.p-*`, `.m-*`) with no directional spacing utility proliferation (no `.px-*`/`.py-*`/`.mx-*`/`.my-*`) and no numeric `--dim-*` scale.
2. **Typography (`--text-*`)**: Fluidly clamped heading sizes (`clamp()`), comfortable `65ch` prose measure, and `text-wrap: balance` / `text-wrap: pretty`.
3. **Border Radius (`--radius-*`)**: Clamped curve from `0` to `9999px`.
4. **Component Density (`.xs`, `.sm`, `.md`, `.lg`, `.xl`)**: Composite modifiers on interactive controls (`button`, `input`, `select`) that proportionally adjust height, padding, and font size.

### Layout Utilities in Core

- **Flex**: `.row`, `.column`, `.wrap`, `.wrap-reverse`, `.grow`.
- **Intrinsic Grid**: Single `.grid` primitive (`repeat(auto-fit, minmax(min(var(--grid-min, 16rem), 100%), 1fr))`) plus `.col-span-full`. Fixed non-responsive grid classes (`.grid-cols-1..12`, `.grid-rows-*`, `.col-span-1..4`) are excluded.
- **Alignment & Sizing**: `.items-*`, `.content-*`, `.justify-items-*`, `.place-items-*`, `.align-self-*`, `.justify-self-*`, `.w-full`, `.h-full`.

---

## 4. Selector, Interactivity & Variable Isolation Conventions (ADR 0002 & 0004)

1. **Standard HTML5 & Class Selectors Only**:
   - Use standard class selectors (`.row`, `.column`, `.card`, `.badge`) on valid HTML5 elements. Hyphen-less custom HTML tags (`<row>`, `<column>`, `<card>`, `<badge>`) are prohibited.
2. **Baseline 2024+ Native Interactivity & ARIA State**:
   - Use native `[popover]`, `<dialog>`, and `<details name="...">` for overlays, drawers, modals, dropdowns, and exclusive accordions—never hidden `<input type="checkbox">` drawer hacks.
   - Style standard ARIA attributes (`[role="tablist"]`, `[role="tab"][aria-selected="true"]`, `[role="tabpanel"]`) for Tabs—never ARIA-invalid `<input type="radio">` inside `role="tab"` or hardcoded `:nth-of-type()` hacks.
3. **Variable Isolation (No Global `@property` Hijacking)**:
   - Only **Semantic intent** context variables (`--background-color`, `--foreground-color`, and **Derived override tokens**) cascade into children.
   - Base typography (`h1`–`h6`) sets CSS properties directly so heading sizes never leak into nested buttons or badges.
   - **Component**-internal non-cascading variables use private `--_*` prefixes—never globally register generic names (`--font-size`, `--height`) with `@property`.
4. **Safe Bare HTML Tags & Low Specificity**:
   - Bare structural tags (`<aside>`, `<header>`, `<footer>`, `<section>`) remain safe anywhere in the DOM; page-level defaults target top-level landmarks (`body > header`, `body > main`, `body > footer`), and bare `<aside>` renders as a subtle content callout.
5. **Accessibility & Theme-Adaptive Icons**:
   - Unified `:focus-visible` focus rings on all interactive elements (never triggered on mouse click).
   - `prefers-reduced-motion` gating for smooth scrolling and transitions; `forced-colors` resilience across borders and icons.
   - Semantic form validation via `:user-invalid` and `[aria-invalid="true"]` (never `label[aria-errormessage]`).
   - Inline SVG data-URI icons use CSS `mask-image` with `background-color: currentColor` (never an auto-pencil icon on plain `input[type="text"]`).
