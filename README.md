# No More\* CSS (`no-more-css`)

> **\*Almost no more CSS.** Achieve **80% of your UI in 20% of the time and code**—writing clean, readable, maintainable HTML without fighting the framework when you need to extend or break out of it.

**No More CSS** is a zero-JavaScript, semantic-first CSS framework built on modern baseline CSS features: **Cascade Layers (`@layer`)**, **OKLCH relative color syntax (`oklch(from ...)`)**, **`:has()` state machines**, and **native CSS nesting**.

---

## 1. Goal & Vision

Modern frontend development has polarized into two extremes:

1. **Utility-class soup (Tailwind)**: Total control, but every component becomes a 15–25 class string in HTML—forcing you into wrapper components or build steps just to keep markup readable.
2. **Rigid classless resets (Water.css, Pico CSS)**: Clean HTML for simple Markdown pages, but they get in your way the moment you build a real application layout, customize a component, or need composable status variants.

**No More CSS is built on four guiding principles:**

1. **Less Is More (The 80/20 Rule)**: Cover **90%** of UI structure with semantic HTML5, standard ARIA roles, and ergonomic custom layout tags (`<row>`, `<column>`, `<card>`), and the remaining **10%** with a small, high-leverage set of intent and spacing modifiers (`.primary`, `.danger`, `.outline`, `.gap-4`, `.p-4`).
2. **Clean, Readable, Maintainable Code**: Markup should read like a structured document (`<row class="items-center gap-4"><button class="danger outline">Delete</button></row>`), not a serialized stylesheet.
3. **Never Get in the Developer's Way**: Bare HTML tags (`<aside>`, `<header>`, `<footer>`, `<b>`, `<input>`) have safe, predictable defaults everywhere in the DOM. Heavy structural opinions only apply when explicitly opted into.
4. **Effortless Extension & Breakout**: Because 100% of the framework lives inside CSS `@layer`s (`@layer reset, theme, base, layout, components, utilities;`), **any normal unlayered CSS rule you write automatically wins**—with zero specificity wars and zero `!important`.

---

## 2. What No More CSS Does Differently

### A. Dual-Selector Ergonomics (Semantic HTML + Custom Tags + Classes)

Use the markup style that fits your stack and validator:

- **Ergonomic custom tags**: `<row>`, `<column>`, `<inline-row>`, `<inline-column>`, `<card>`, `<badge>` read like first-class layout primitives directly in HTML.
- **Standard class/semantic equivalents**: `.row`, `.column`, `.card`, `.badge`, `<article class="card">` work identically for strict HTML5 validators or JSX/SSR environments.

### B. Universal Context-Variable Intent System

Most frameworks either duplicate color classes across every component (`.btn-danger`, `.badge-danger`, `.alert-danger`, `.input-error`) or require repeating multiple utility classes (`bg-red-600 text-white hover:bg-red-700 border-red-600`).

In **No More CSS**, semantic intent classes (`.primary`, `.secondary`, `.success`, `.danger`, `.warning`, `.info`, `.surface`, `.disabled`) set **local CSS context variables** on any element:

```css
.danger {
  --background-color: var(--danger);
  --foreground-color: var(--danger-content);
  --background-color-accent: oklch(
    from var(--background-color) calc(l + var(--accent-delta)) c h
  );
}
```

Every component (`<button>`, `<card>`, `<input>`, `[role="switch"]`, `<badge>`, `[role="alert"]`, `<blockquote>`, `<ul>`) consumes those context variables—and surface modifiers like `.outline` or `.muted` flip how any component renders them. **8 intents × 2 modifiers × 5 sizes = 80 component variations from 15 classes.**

### C. Zero-JS Interactivity via `:has()` + Modern HTML5 Primitives

No More CSS delivers interactive UI widgets with **0 KB of JavaScript**:

- **Dual-trigger state selectors**: Tabs (`[role="tablist"]`) and collapsible drawers work in pure static HTML via `<input type="radio" | "checkbox">` + `:has(:checked)` (with `:has(:focus-visible)` keyboard rings), **and** respond to standard ARIA state attributes (`[aria-selected="true"]`, `[aria-expanded="true"]`) when driven by HTMX, Astro, or React.
- **Native browser primitives**: First-class styling for `<details>`/`<summary>` accordions, `<dialog>` modals, the HTML `[popover]` API, `input[type="checkbox"][role="switch"]`, `<progress>`, and `<meter>`.

### D. Domain-Appropriate Sizing Scales (Numeric vs. T-Shirt)

Different CSS properties follow different mathematical curves:

- **Numeric Scale (`0, 1, 2, 3, 4, 6, 8, 12, 16` via `--dim-*`)** for spacing, gaps, padding, margin, and dimensions (`.gap-2`, `.p-4`).
- **T-Shirt Scale (`xs`, `sm`, `md`, `lg`, `xl`...)** strictly where perceptual steps apply:
  - **Typography (`--text-xs`..`--text-4xl`)**: Geometric/harmonic modular scale.
  - **Border Radius (`--radius-none`, `sm`, `md`, `lg`, `xl`, `full`)**: Clamped 6-step curve.
  - **Component Density (`.xs`, `.sm`, `.lg`, `.xl`)**: Composite modifiers that scale height, padding, and font size together on buttons and inputs.

---

## 3. Strengths & Weaknesses (Honest Trade-Offs)

### Strengths

- **80% of the UI in 20% of the code**: Drastically reduces HTML verbosity while providing polished layouts, forms, typography, and interactive widgets out of the box.
- **Zero JS runtime & zero framework lock-in**: Works identically in plain HTML, Astro, HTMX, Go/Rust templates, Markdown, Svelte, or React.
- **Zero-friction overrides via `@layer`**: Any custom CSS rule you write outside `@layer` overrides component defaults without specificity hacks or `!important`.
- **Dynamic OKLCH theming**: Hover, active, and muted states are computed automatically in perceptually uniform OKLCH space (`oklch(from ...)`), so re-theming only requires overriding base semantic tokens.

### Weaknesses & Non-Goals

- **Requires modern baseline browsers**: Relies on `:has()`, `@layer`, native CSS nesting, and `oklch(from ...)`. Legacy browsers (pre-2023/2024) are intentionally unsupported.
- **Not an atomic utility generator**: By design, No More CSS does not ship thousands of one-off property utilities. When you need bespoke styling beyond the 80/20 core, you simply write standard CSS (which cleanly overrides the framework via `@layer`).
- **Pure-CSS `:has(:checked)` state doesn't mutate DOM ARIA attributes**: While checkbox/radio state machines are keyboard-accessible and zero-JS, dynamic `aria-selected` / `aria-expanded` announcements require either native elements (`<details>`, `<dialog>`, `[popover]`) or syncing the attribute in your app (both selectors are supported).

---

## 4. Documentation & Architecture Links

- **[DISCOVERY.md](file:///Users/tristan/Workspace/no-more-css/DISCOVERY.md)**: Product discovery, settled design decisions, the 4 architectural traps to avoid, and the prioritized v1.0 execution checklist.
- **[DESIGN_SYSTEM_README.md](file:///Users/tristan/Workspace/no-more-css/DESIGN_SYSTEM_README.md)**: Technical specification for `@layer` ordering, OKLCH tokens, universal context variables, and sizing scales.
