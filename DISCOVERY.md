# Product & Architecture Discovery (`no-more-css`)

> **Status**: v1.0 Architecture Settled (ADRs [0002](docs/adr/0002-layered-delivery-and-standard-html.md)–[0004](docs/adr/0004-baseline-2024-native-interactivity.md))  
> **Guiding North Star**: _"Less is more. Achieve 80% of the UI in 20% of the time and code. Support clean, readable, maintainable markup. Never get in the developer's way, and make extending or breaking out of the framework effortless."_

For canonical terms, see [`GLOSSARY.md`](GLOSSARY.md). For the per-layer item inventory and migration status, see [`CATALOG.md`](CATALOG.md).

---

## 1. Problem Statement & Market Gap

Modern CSS workflows force developers into an uncomfortable binary:

1. **Atomic Utility Frameworks (Tailwind)**: Maximum flexibility, but every component becomes a 15–25 class string inside HTML, requiring component wrappers or build pipelines just to keep markup readable.
2. **Classless / Minimal Resets (Pico CSS, Water.css, Milligram)**: Great for a single Markdown page, but developers hit a wall within hours when they need 2D app layouts, flexbox/grid alignment, composable status variants, or interactive UI widgets.

**No More\* CSS** occupies the middle ground enabled by **Baseline 2024+ CSS** (`@layer`, `color-mix(in oklch, ...)`, `light-dark()`, `:has()`, native nesting, `<dialog>`, `[popover]`, `<details name="...">`, Container Queries):

- **90% Semantic HTML5, ARIA roles, and standard layout/component classes (`.row`, `.column`, `.grid`, `.card`)**
- **10% Composable escape-hatch modifiers (`.primary`, `.danger`, `.outline`, `.gap-md`, `.p-md`)**

---

## 2. Settled Design Decisions (v1.0)

| Decision Area                               | Settled Direction                                                                                                                                       | Rationale                                                                                                                                     |
| :------------------------------------------ | :------------------------------------------------------------------------------------------------------------------------------------------------------ | :-------------------------------------------------------------------------------------------------------------------------------------------- |
| **1. 3+1 Layered Architecture**             | **Core** (imported), **Components** (v1 bundle + copy-paste recipes), **Layouts** (copy-paste only, `@layer layout`), crossed by the **Teaching layer** | Separates foundational HTML5/theme defaults from reusable UI **Components** and page **Layouts**, eliminating forced page shells.             |
| **2. Standard HTML5 & Classes**             | **Standard class selectors only** (`.row`, `.column`, `.card`, `.badge`); **drop hyphen-less custom HTML tags**                                         | Hyphen-less custom tags violate the HTML Living Standard, break TypeScript JSX, and undermine the **Teaching layer**.                         |
| **3. Baseline 2024+ Interactivity**         | **Native HTML5 (`[popover]`, `<dialog>`, `<details name="...">`)** + **clean ARIA state styling (`[role="tab"][aria-selected="true"]`)**                | Native Top Layer primitives give Escape-to-close, light-dismiss, and focus return for free; drops checkbox drawer and radio-inside-tab hacks. |
| **4. Unified T-Shirt Scale**                | **Capped 7-step T-shirt vocabulary (`none`, `xs`, `sm`, `md`, `lg`, `xl`, `2xl`)** across spacing, typography, radius, and **Component** density        | One memorable vocabulary (`0`..`3rem` for `.gap-*`, `.p-*`, `.m-*`) without numeric `--dim-*` or directional spacing sprawl.                  |
| **5. Intrinsic Grid & Utilities**           | **Flex (`.row`, `.column`, `.wrap`, `.grow`) + single intrinsic `.grid` + alignment helpers + `.col-span-full`**                                        | Adapts across viewports with zero media queries; removes non-responsive `.grid-cols-1..12` and Sass utility generators.                       |
| **6. Theming & Derived Override Tokens**    | **`light-dark()` + `color-scheme: light dark` + point-of-use `color-mix(in oklch, ...)`**; 18-hue palette moved to optional `no-more-css/colors`        | Overriding base tokens on `:root` or any nested subtree recomputes derived states without clamping dark surfaces; keeps **Core** minimal.     |
| **7. Semantic Intents & Surface Modifiers** | **Semantic intents** (`.primary`..`.disabled`) with explicit `--*-content` pairs + **Surface modifiers** (`.outline`, `.muted`)                         | One semantic class themes any element or **Component** without `.btn-*` / `.badge-*` class multiplication or fragile lightness math.          |
| **8. Variable Isolation**                   | **Direct CSS properties on base elements (`h1`–`h6`) + `--_*` private variables in Components**                                                         | Prevents heading typography leaks without globally registering generic custom property names with `@property`.                                |
| **9. Native CSS Build**                     | **100% native CSS + `@layer` (`reset, theme, base, layout, components, utilities`)**, built via LightningCSS; **drop Sass**                             | Native CSS has nesting and custom properties; strict `@layer` wrapping eliminates `!important` and guarantees unlayered user CSS always wins. |

---

## 3. Core Strengths vs. Superseded Legacy Traps

### What Makes the Vision Shine

1. **Effortless Breakout via `@layer`**: Because 100% of **Core**, **Components**, and **Layouts** sit inside `@layer`, _any_ unlayered CSS rule written by a developer automatically overrides the framework without specificity battles or `!important`.
2. **Combinatorial Leverage**: 8 **Semantic intent** classes × 2 **Surface modifiers** (`.outline`, `.muted`) × 5 **Component** density sizes (`.xs`..`.xl`) = **80 component variations from 15 CSS classes**.
3. **Teaching Layer ("Source-as-Textbook")**: Hand-written, commented native CSS paired with "CSS Anatomy" breakdowns and "breaking out cleanly" guides teaches idiomatic Baseline 2024+ CSS.

### Legacy Traps Superseded by ADRs 0002–0004

The earlier v0.x codebase accumulated four traps that are explicitly resolved in v1.0 (tracked per file in [`CATALOG.md`](CATALOG.md)):

1. **Over-Styling Bare Structural HTML Tags _(Superseded)_**: Bare `<aside>`, `<header>`, and `<footer>` are kept safe anywhere in the DOM; page-level defaults target top-level landmarks (`body > header/main/footer`), bare `<aside>` renders as a gentle callout, and collapsible drawers move to the `[popover]`/`<dialog>` Drawer **Component**.
2. **Clever `:has()` Checkbox/Radio Hacks _(Superseded by ADR 0004)_**: Hidden checkbox drawers and ARIA-invalid `<input type="radio">` inside `role="tab"` hacks are replaced by native `[popover]`, `<dialog>`, `<details name="...">`, and clean ARIA state styling (`[role="tab"][aria-selected="true"]`).
3. **Utility Creep & Sass Generators _(Superseded by ADR 0002)_**: `src/spacing.scss`, `src/size.scss`, `src/dimension.scss`, `src/utilities.scss`, numeric `--dim-*` tokens, directional spacing utilities, and fixed `.grid-cols-*` classes are removed in favor of the capped 7-step T-shirt scale and intrinsic `.grid`.
4. **Inherited Custom Property Collisions _(Superseded by ADR 0003)_**: Earlier discovery considered global `@property` (`inherits: false`) registrations; v1.0 instead sets CSS properties directly on base elements (`h1`–`h6`) and prefixes **Component**-internal variables with `--_*`.

---

## 4. V1 Execution Roadmap (Tracked in [`CATALOG.md`](CATALOG.md))

1. **Native Build & Verification Gates**: Configure LightningCSS with Baseline 2024+ targets, publish package exports (`no-more-css`, `no-more-css/core`, `no-more-css/components`, `no-more-css/colors`), enforce Baseline 2024 CSS linting (`@eslint/css`) and **Core** gzip budgets, and verify architectural and rendered invariants via `npm run check`.
2. **Layer 1 — Core**: Implement `@layer reset` & `@layer theme` (`light-dark()`, **Derived override tokens**, explicit `--*-content` pairs, `--page-width`, a11y baselines), `@layer base` (classless top-level landmarks, contextual `<nav>`, full-column prose, `clamp()` headings, `a[role="button"]`, markup-agnostic semantic forms with `:user-invalid`, Switch `input[type="checkbox"][role="switch"]`, and `[role="group"]`, native `<details>`/`<dialog>`/`[popover]`/`<progress>`/`<meter>`), and `@layer utilities` (**Semantic intents**, **Surface modifiers**, Flex, intrinsic `.grid`, alignment, capped 7-step T-shirt spacing, control density modifiers).
3. **Layer 2 — Components**: Build Card (`.card`), Alert (`[role="alert"]`), Badge (`.badge`), `[popover]`/`<dialog>` Drawer, and ARIA Tabs (`[role="tablist"]`) in `@layer components`.
4. **Layer 3 — Layouts**: Publish 6+ copy-paste-only semantic landmark **Layouts** in `@layer layout` with idempotent layer headers.
5. **Layer 4 — Teaching Layer & Docs Migration**: Migrate `docs/` to native **Core** + **Components** entry points, add "CSS Anatomy" breakdowns, and publish "breaking out cleanly" guides.
