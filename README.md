# No More\* CSS (`no-more-css`)

> **\*Almost no more CSS.** Achieve **80% of your UI in 20% of the time and code**—writing clean, readable, standards-compliant HTML without fighting the framework when you need to extend or break out of it.

**No More CSS** is a zero-JavaScript, semantic-first CSS framework built on **100% native Baseline 2024+ CSS**: **Cascade Layers (`@layer`)**, **`color-mix(in oklch, ...)`** & **`light-dark()`**, **native HTML5 primitives (`[popover]`, `<dialog>`, `<details name="...">`)**, **Container Queries**, and **native CSS nesting**.

---

## 1. Goal & Vision

Modern frontend development has polarized into two extremes:

1. **Utility-class soup (Tailwind)**: Total control, but every component becomes a 15–25 class string in HTML—forcing you into wrapper components or build steps just to keep markup readable.
2. **Rigid classless resets (Water.css, Pico CSS)**: Clean HTML for simple Markdown pages, but they get in your way the moment you build a real application layout, customize a component, or need composable status variants.

**No More CSS is built on four guiding principles:**

1. **Less Is More (The 80/20 Rule)**: Cover **90%** of UI structure with semantic HTML5, standard ARIA roles, and standard layout/component classes (`.row`, `.column`, `.grid`, `.card`), and the remaining **10%** with a small, high-leverage set of **Semantic intent**, **Surface modifier**, and capped T-shirt spacing utilities (`.primary`, `.danger`, `.outline`, `.gap-md`, `.p-md`).
2. **Clean, Readable, Valid HTML**: Markup should read like a structured document (`<div class="row items-center gap-md"><button class="danger outline">Delete</button></div>`) using valid HTML5 elements and standard classes—never hyphen-less custom HTML tags.
3. **Never Get in the Developer's Way**: Bare HTML tags (`<aside>`, `<header>`, `<footer>`, `<b>`, `<input>`) have safe, predictable defaults everywhere in the DOM. Heavy structural opinions only apply to top-level landmarks or when explicitly opted into.
4. **Effortless Extension & Breakout**: Because 100% of the framework lives inside CSS `@layer`s (`@layer reset, theme, base, layout, components, utilities;`), **any normal unlayered CSS rule you write automatically wins**—with zero specificity wars and zero `!important`.

---

## 2. The 3+1 Layered Architecture

`no-more-css` is organized into three horizontal layers crossed by a vertical **Teaching layer** (see [`GLOSSARY.md`](GLOSSARY.md) and [ADR 0002](docs/adr/0002-layered-delivery-and-standard-html.md)):

1. **Core (Imported — `no-more-css/core`)**: Lean, standards-compliant stylesheet covering standard HTML5 semantic elements and native browser primitives (`<form>`, `<table>`, `<details>`, `<dialog>`, `[popover]`, `<figure>`, `<dl>`, `<nav>`, `<progress>`, `<meter>`), safe top-level landmark defaults, an overridable minimal-variable theming engine, and curated Flex, intrinsic `.grid`, alignment, capped T-shirt spacing, **Semantic intent**, **Surface modifier**, and density utilities.
2. **Components (Imported v1 bundle `no-more-css/components` + copy-paste recipes)**: Reusable UI **Components** and ARIA controls not provided natively by HTML (Card, Alert, Badge, Switch, Navbar, Drawer, Tabs)—strictly zero-JS-runtime, wrapped in `@layer components` with an idempotent cascade layer header, and sourced from the exact same CSS files for both the bundle and documentation recipes.
3. **Layouts (Copy-paste only, never imported)**: A catalog of real-world page structures built from semantic HTML landmarks (`<header>`, `<nav>`, `<main>`, `<aside>`, `<footer>`) and modern Flex, Grid, Subgrid, and Container Queries wrapped in `@layer layout`.
4. **Teaching layer (Vertical across Core, Components, and Layouts)**: Readable, commented, Sass-free native CSS source files ("source-as-textbook"), annotated "CSS Anatomy" explanations, and "breaking out cleanly" guides for unlayered CSS overrides.

---

## 3. What No More CSS Does Differently

### A. Universal Semantic Intent & Derived Override Tokens

Most frameworks either duplicate color classes across every component (`.btn-danger`, `.badge-danger`, `.alert-danger`, `.input-error`) or require repeating multiple utility classes (`bg-red-600 text-white hover:bg-red-700 border-red-600`).

In **No More CSS**, **Semantic intent** classes (`.primary`, `.secondary`, `.success`, `.danger`, `.warning`, `.info`, `.surface`, `.disabled`) set local context variables (`--background-color`, `--foreground-color`) with explicit `--*-content` contrast pairs, while **Derived override tokens** (such as hover and muted states) are left unset on `:root` and evaluated at point of use via `color-mix(in oklch, ...)` toward the contrasting pole. **Surface modifiers** (`.outline`, `.muted`) flip how any element or **Component** renders its active **Semantic intent**.

### B. Zero-JS Baseline 2024+ Interactivity

No More CSS delivers interactive UI controls and **Components** with **0 KB of JavaScript**:

- **Native HTML5 primitives**: First-class styling for `[popover]`, `<dialog>`, `<details name="...">` exclusive accordions, `input[type="checkbox"][role="switch"]`, `<progress>`, and `<meter>`—leveraging the native Top Layer, Escape-to-close, light-dismiss, and focus return without checkbox hacks or `z-index` wars.
- **Accessible ARIA state styling**: **Components** like Tabs (`[role="tablist"]`, `[role="tab"][aria-selected="true"]`, `[role="tabpanel"]`) style standard ARIA attributes cleanly without shipping a JS runtime or ARIA-invalid radio-inside-tab hacks.

### C. Unified Capped 7-Step T-Shirt Scale

A single, memorable 7-step T-shirt vocabulary (`none`, `xs`, `sm`, `md`, `lg`, `xl`, `2xl`) governs spacing (all-sides `.gap-*`, `.p-*`, `.m-*` from `0` to `3rem`), typography (`--text-*` with fluid `clamp()` headings), border radius (`--radius-*`), and **Component** density (`.xs`..`.xl`), with each domain using its own perceptual curve underneath.

---

## 4. Strengths & Weaknesses (Honest Trade-Offs)

### Strengths

- **80% of the UI in 20% of the code**: Drastically reduces HTML verbosity while providing polished forms, typography, intrinsic grids, and interactive **Components** out of the box.
- **Zero JS runtime & zero Sass**: 100% native Baseline 2024+ CSS built with LightningCSS; works identically in plain HTML, Astro, HTMX, Go/Rust templates, Markdown, Svelte, or React.
- **Zero-friction overrides via `@layer`**: Any custom CSS rule you write outside `@layer` overrides **Core**, **Components**, and **Layouts** without specificity hacks or `!important`.
- **Automatic light/dark & subtree theming**: Uses `color-scheme: light dark`, `light-dark()`, and point-of-use `color-mix(in oklch, ...)` so overriding a base token on `:root` or any nested subtree recomputes derived states automatically without dark-surface clamping.

### Weaknesses & Non-Goals

- **Requires Baseline 2024+ browsers**: Relies on `@layer`, `:has()`, `oklch()` / `color-mix(in oklch, ...)`, `light-dark()`, native CSS nesting, `[popover]`, and Container Queries. Legacy browsers are intentionally unsupported.
- **Not an atomic utility generator**: By design, No More CSS does not ship hundreds of directional spacing or fixed-column grid utilities. When you need bespoke styling beyond the 80/20 **Core**, you write standard CSS (which cleanly overrides the framework via `@layer`).
- **Zero-JS ARIA state syncing**: CSS styles standard ARIA attributes (`[aria-selected="true"]`) rather than shipping JavaScript or using ARIA-invalid DOM hacks; your app, framework, or a tiny progressive-enhancement snippet toggles the attribute.

---

## 5. Documentation & Architecture Links

- **[GLOSSARY.md](file:///Users/tristan/Workspace/no-more-css/GLOSSARY.md)**: Shared domain vocabulary for the 3+1 layered architecture.
- **[CATALOG.md](file:///Users/tristan/Workspace/no-more-css/CATALOG.md)**: Authoritative per-layer catalogs for **Core**, **Components**, **Layouts**, and the **Teaching layer**.
- **[DESIGN_SYSTEM_README.md](file:///Users/tristan/Workspace/no-more-css/DESIGN_SYSTEM_README.md)**: Technical specification for `@layer` ordering, `light-dark()` / `color-mix(in oklch, ...)` theming, **Derived override tokens**, and the capped T-shirt scale.
- **[DISCOVERY.md](file:///Users/tristan/Workspace/no-more-css/DISCOVERY.md)**: Product discovery, settled design decisions, and v1 architecture alignment.
- **[ADRs](file:///Users/tristan/Workspace/no-more-css/docs/adr/)**: Architectural Decision Records ([0002](docs/adr/0002-layered-delivery-and-standard-html.md), [0003](docs/adr/0003-undefined-override-hooks-and-color-mix-theming.md), [0004](docs/adr/0004-baseline-2024-native-interactivity.md)).
