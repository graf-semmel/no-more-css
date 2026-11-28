# Design System Architecture

This document defines the technical architecture for **No More CSS**: cascade layer ordering, the OKLCH color and context-variable system, domain-specific sizing scales, and selector conventions.

---

## 1. CSS Cascade Layers (`@layer`)

Every rule in the framework belongs to one of six explicit cascade layers, declared in order of ascending precedence:

```css
@layer reset, theme, base, layout, components, utilities;
```

1. **`reset`**: Box-sizing, document defaults, media normalization.
2. **`theme`**: Palette tokens (`--grey-0`..`--grey-950`, etc.), semantic tokens (`:root` and `[data-theme="dark"]`), and scale tokens (`--dim-*`, `--text-*`, `--radius-*`).
3. **`base`**: Default element typography (`body`, `h1`–`h6`, inline elements, links, lists, code, tables) and semantic context-variable mappings (`.primary`, `.danger`, etc.).
4. **`layout`**: Page structure (`body > header/main/footer`, `.container`, `.blog`), flexbox (`row`/`.row`, `column`/`.column`), and grid (`.grid`, `.grid-cols-*`).
5. **`components`**: Interactive and UI components (`button`, `input`, `select`, `textarea`, `form`, `switch`, `tabs`, `card`, `aside`, `details`, `dialog`, `[popover]`, `progress`, `meter`, `badge`, `[role="alert"]`).
6. **`utilities`**: Escape-hatch spacing, sizing, alignment, and display utilities (`.gap-*`, `.p-*`, `.m-*`, `.w-full`, etc.).

> **Rule**: Never leave rules unlayered and never use `!important` in framework stylesheets. Because `utilities` sits above `components` and `layout`, utility classes naturally override component defaults regardless of selector specificity.

---

## 2. Color System & Universal Context Variables

### A. Two-Tier Token Hierarchy

1. **OKLCH Palette Tokens (`src/colors.css`)**: Perceptually uniform palettes generated via `uico` (`src/build-colors.ts`) across 18 hues (`0`/`50` through `950`, e.g., `--blue-600`, `--grey-100`).
2. **Semantic Tokens (`src/theme.css`)**: Functional UI tokens defined for light mode (`:root`) and dark mode (`[data-theme="dark"]`):
   - **Brand & Status**: `--primary`, `--secondary`, `--success`, `--danger`, `--warning`, `--info` and their contrast pairs (`--primary-content`, etc.).
   - **Surfaces & Canvas**: `--background`, `--background-content`, `--background-content-muted`, `--surface`, `--surface-content`, `--disabled`, `--disabled-content`.

### B. Universal Context-Variable Pattern (`src/base.css`)

Instead of duplicating color classes per component (`.btn-danger`, `.badge-danger`, `.alert-danger`), semantic intent classes set **local context variables** on any element:

```css
.primary,
.secondary,
.success,
.danger,
.warning,
.info,
.surface,
.disabled {
  --background-color-accent: oklch(
    from var(--background-color) calc(l + var(--accent-delta)) c h
  );
  --background-color-muted: oklch(
    from var(--background-color) calc(l + var(--muted-delta)) c h /
      var(--muted-alpha)
  );
}
```

| Intent Class                       | `--background-color` | `--foreground-color`       |
| :--------------------------------- | :------------------- | :------------------------- |
| `.primary` _(default on `button`)_ | `var(--primary)`     | `var(--primary-content)`   |
| `.secondary`                       | `var(--secondary)`   | `var(--secondary-content)` |
| `.success`                         | `var(--success)`     | `var(--success-content)`   |
| `.danger`                          | `var(--danger)`      | `var(--danger-content)`    |
| `.warning`                         | `var(--warning)`     | `var(--warning-content)`   |
| `.info`                            | `var(--info)`        | `var(--info-content)`      |
| `.surface`                         | `var(--surface)`     | `var(--surface-content)`   |
| `.disabled`                        | `var(--disabled)`    | `var(--disabled-content)`  |

Components (`button`, `card`, `input`, `switch`, `badge`, `[role="alert"]`, `blockquote`, `ul`/`ol`) read `--background-color`, `--foreground-color`, and `--background-color-accent`, while variant modifiers like `.outline` or `.muted` change how those variables are applied (e.g., transparent background with `--background-color` border and text).

---

## 3. Domain-Specific Sizing & Spacing Scales

Different visual properties scale on different curves:

### A. Numeric Scale for Spacing, Gaps, and Dimensions (`--dim-*`)

Spacing, padding, margin, and flex/grid gaps use a base-`0.25rem` numeric progression:

- **Tokens**: `--dim-0` (`0`), `--dim-1` (`0.25rem`), `--dim-2` (`0.5rem`), `--dim-3` (`0.75rem`), `--dim-4` (`1rem`), `--dim-6` (`1.5rem`), `--dim-8` (`2rem`), `--dim-12` (`3rem`), `--dim-16` (`4rem`).
- **Utilities**: `.gap-{n}`, `.p-{n}` / `.px-{n}` / `.py-{n}`, `.m-{n}` / `.mx-{n}` / `.my-{n}`.

### B. T-Shirt Scales for Typography, Radius, and Component Density

T-shirt names (`xs`, `sm`, `md`, `lg`, `xl`...) are reserved for perceptual scales where each domain has its own appropriate curve:

1. **Typography (`--text-*`)**: Geometric/harmonic scale anchored at `--text-base: 1rem` with `--text-size-multiplier: 1.3` (`--text-xs`, `--text-sm`, `--text-base`, `--text-lg`, `--text-xl`, `--text-2xl`, `--text-3xl`, `--text-4xl`).
2. **Border Radius (`--radius-*`)**: Clamped 6-step scale (`--radius-none: 0`, `--radius-sm: 0.25rem`, `--radius: 0.375rem`, `--radius-lg: 0.5rem`, `--radius-xl: 0.75rem`, `--radius-full: 9999px`).
3. **Component Size Modifiers (`.xs`, `.sm`, `.lg`, `.xl`)**: Composite density classes on interactive controls (`button`, `input`, `select`) that proportionally adjust `--height`, `--padding-x`, `--padding-y`, and `--font-size`.

---

## 4. Selector & Interactive Component Conventions

1. **Dual-Selector Layout & Container Primitives**:
   - Always pair ergonomic custom tags with class selectors: `row, .row`, `column, .column`, `inline-row, .inline-row`, `inline-column, .inline-column`, `card, .card`, `badge, .badge`.
2. **Dual-Trigger Zero-JS Interactivity**:
   - Interactive widgets support both CSS-only `:has(input:checked)` state machines AND standard ARIA state attributes (`[aria-selected="true"]`, `[aria-expanded="true"]`).
   - Hidden state inputs (`input[type="radio" | "checkbox"]`) must remain keyboard-focusable (`opacity: 0; position: absolute; width: 0; height: 0;`) and display a visible focus ring on the parent control via `:has(input:focus-visible)`.
3. **Theme-Adaptive SVG Icons**:
   - Inline SVG data-URI icons on semantic inputs (`search`, `tel`, `url`, `password`, validation alert) and `<select>` use CSS `mask-image` with `background-color: currentColor` so icons automatically adapt to light mode, dark mode, and validation states.
4. **Safe Bare HTML Tags & Low Specificity**:
   - Bare structural tags (`aside`, `header`, `footer`, `section`) must remain safe anywhere in the DOM (e.g., an `<aside>` inside an article must not turn into a fixed 300px app drawer). Scope app-shell layout opinions to explicit selectors (`body > aside`, `aside.drawer`, `<drawer>`) and keep descendant selector chains flat.
5. **Isolated Component Custom Properties**:
   - Only semantic context variables (`--background-color`, `--foreground-color`, `--background-color-accent`, `--background-color-muted`) are designed to cascade into child elements.
   - Internal component sizing variables (such as `--font-size`, `--font-weight`, `--height`) must either be registered with `@property` (`inherits: false`) or applied directly to CSS properties so parent typography (`h1`–`h6`) never leaks into nested components (`button`, `badge`).
