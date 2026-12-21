# No More CSS: 3+1 Layered Architecture (v1)

Status: ready
Labels: ready-for-agent

## Problem Statement

The current `no-more-css` codebase contradicts its own vision. Rather than providing a lean, standards-compliant CSS foundation that stays out of the developer's way and teaches modern CSS, the repository mixes competing concerns into a flat, partially unlayered Sass/CSS bundle:

- Bare HTML elements carry surprising, heavy layout opinions (turning every `<aside>` into a fixed full-height sidebar and coloring inline emphasis tags in brand violet), forcing developers to fight the framework when those elements appear inside articles or cards.
- Hyphen-less custom HTML tags (`<row>`, `<column>`, `<card>`, `<badge>`) violate the HTML Living Standard, break TypeScript JSX, encourage non-semantic wrappers, and undermine the credibility of a semantic-first CSS library.
- Sass loops and flat utility files generate hundreds of non-responsive Tailwind-clone spacing, sizing, and fixed-column grid classes, bloating the stylesheet without providing Tailwind's responsive variants or tree-shaking.
- An 18-hue, ~200-token color palette is bundled into the default stylesheet, obscuring the goal of theming a page with just a few CSS variables, while naive lightness-delta math clamps dark brand surfaces to pure black and breaks nested subtree overrides.
- Outdated checkbox drawers and ARIA-invalid radio-inside-tab CSS hacks teach brittle workarounds instead of Baseline 2024+ native browser primitives.
- Essential production baselines (consistent `:focus-visible` rings, `prefers-reduced-motion`, `forced-colors`, dark-mode `color-scheme`, semantic form validation, prose typography rhythm, and package exports) are missing or inconsistent.

## Solution

Re-architect `no-more-css` into a cohesive **3 + 1 layered architecture** built on 100% native Baseline 2024+ CSS (zero Sass, zero JavaScript runtime), documented in ADRs 0002–0004:

1. **Core (Imported)**: A lean, standards-compliant stylesheet covering standard HTML5 semantic elements and native browser primitives (including forms, tables, `<details>`, `<dialog>`, `[popover]`, `<figure>`, `<dl>`, `<nav>`, `<progress>`, `<meter>`), safe top-level landmark defaults, an overridable minimal-variable theming engine, and tightly curated flex, intrinsic grid, alignment, capped T-shirt spacing, semantic intent, surface modifier, and density utilities.
2. **Components (Imported as a single v1 bundle + copy-pasteable per Component)**: Reusable UI design patterns and ARIA controls not provided natively by HTML (cards, tabs, drawers, alerts, badges, switches, navbars), strictly zero-JS-runtime, wrapped in `@layer components` with an idempotent cascade layer header, and sourced from the exact same CSS files for both the bundle and documentation recipes.
3. **Layouts (Copy-paste only, nothing imported)**: A catalog of common real-world page structures written with pure semantic HTML landmarks and modern Flex, Grid, and Container Query CSS wrapped in `@layer layout` with an idempotent cascade layer header, inspected and copied directly from the documentation without importing a layout library.
4. **Teaching layer (Vertical across Core, Components, and Layouts)**: Clean, commented, Sass-free native CSS source files meant to be read directly ("source-as-textbook"), annotated "CSS Anatomy" explanations for every Core primitive, Component, and Layout, and "breaking out cleanly" guides showing how to override the library with unlayered CSS.

Each layer is governed by an explicit **catalog** tracking what exists, what is refactored or removed, and what is planned for v1.

## User Stories

1. As a developer starting a new web page, I want to import only Core and write standard valid HTML5, so that my page looks polished out of the box without learning dozens of framework-specific classes or using non-standard custom tags.
2. As a developer using strict HTML5 validators or TypeScript JSX frameworks, I want standard class selectors (`.row`, `.column`, `.card`, `.badge`) with zero hyphen-less custom HTML tags, so that my markup validates cleanly and compiles without JSX type hacks.
3. As a developer writing content-heavy pages, I want top-level page landmarks (direct header, main, and footer) to have minimal, safe defaults and bare `<aside>` elements to render as subtle content callouts, so that nested headers, footers, and asides inside cards or articles are never hijacked.
4. As a developer theming a site quickly, I want to override just a few high-leverage semantic theme variables (such as primary, secondary, background, surface, font, and radius), so that the entire site re-themes cohesively with automatic hover and muted states.
5. As a developer with strict brand guidelines, I want derived override tokens (such as hover and muted overrides) left unset by default and evaluated at point of use, so that overriding a base color on the root or on any nested subtree automatically recomputes derived states while setting a derived override token anywhere grants full manual control.
6. As a developer using dark brand colors (such as near-black primary buttons), I want hover and muted states computed via perceptually uniform OKLCH color mixing toward the contrasting pole rather than fixed lightness subtraction, so that dark surfaces shift visibly instead of clamping to pure black.
7. As a developer caring about contrast accessibility, I want explicit contrast pairs for semantic intents rather than fragile lightness-threshold math, so that text readability stays reliable across saturated hues.
8. As a developer building light-and-dark sites, I want Core to support automatic OS theme adaptation via `color-scheme` and `light-dark()` by default, while allowing explicit light or dark theme overrides on the document root or any nested subtree, so that both global toggles and inverted dark sections work cleanly alongside native browser controls.
9. As a developer who wants curated OKLCH color shades, I want the 18-hue palette available as an optional separate package entry point rather than bundled into Core, so that Core remains lean by default while the palette stays one import away.
10. As a developer arranging elements in flexbox or grid, I want Core to provide `.row`, `.column`, `.wrap`, `.grow`, and a single intrinsic responsive `.grid` primitive parameterized by a minimum item width variable, so that card grids, forms, and galleries adapt across viewports with zero media queries.
11. As a developer fine-tuning flex and grid items, I want compact, mobile-safe alignment helpers (`.items-*`, `.content-*`, `.justify-items-*`, `.place-items-*`, `.align-self-*`, `.justify-self-*`) and a full-width span helper (`.col-span-full`) in Core, without non-responsive fixed-column track bloat, so that common arrangements stay ergonomic without breaking on mobile screens.
12. As a developer applying quick spacing and sizing adjustments, I want a unified, capped 7-step T-shirt spacing scale (`none`, `xs`, `sm`, `md`, `lg`, `xl`, `2xl`) for all-sides `.gap-*`, `.p-*`, and `.m-*`, plus `.w-full` and `.h-full`, so that one memorable vocabulary works across spacing, typography, border radius, and component density without directional utility sprawl.
13. As a developer styling interactive states and statuses, I want universal semantic intents (`.primary`, `.secondary`, `.success`, `.danger`, `.warning`, `.info`, `.surface`, `.disabled`), surface modifiers (`.outline`, `.muted`), and density modifiers (`.xs`..`.xl`) to work consistently across elements and Components, so that I get combinatorial flexibility without component-specific color class multiplication.
14. As a developer writing custom CSS to extend or override the library, I want every rule in Core, Components, and Layouts to live inside explicit cascade layers with zero `!important` declarations, so that any unlayered CSS rule I write always wins cleanly.
15. As a developer nesting elements inside headings or containers, I want base typography to set CSS properties directly and Component-internal custom properties to use private prefixes, so that heading sizes never leak into nested buttons or badges and no global custom property names are hijacked.
16. As a keyboard or screen-reader user, I want consistent `:focus-visible` focus rings on all interactive elements (never triggered by mouse clicks), smooth scrolling and animations gated by `prefers-reduced-motion`, and `forced-colors` resilience across borders and icons, so that every page built with Core meets modern accessibility standards out of the box.
17. As a reader viewing text-heavy pages across mobile and desktop screens, I want comfortable prose line lengths, fluidly clamped heading sizes that never overflow narrow viewports, and balanced/pretty text wrapping, so that typography feels refined without manual overrides.
18. As a developer building web forms, I want Core to style native `<form>`, `<fieldset>`, `<legend>`, `<label>`, help text, and `:user-invalid` / `[aria-invalid="true"]` validation error states cleanly, so that accessible forms work immediately with standard HTML.
19. As a developer building overlays, drawers, modals, dropdowns, and accordions without JavaScript, I want Core and Components to rely on native Baseline 2024+ HTML primitives (`[popover]`, `<dialog>`, `<details name="...">`) and the native Top Layer rather than checkbox hacks or fragile `z-index` stacks, so that Escape-to-close, light-dismiss, focus return, and stacking work reliably.
20. As a developer adopting multiple Components at once, I want a single v1 Components stylesheet entry point I can import alongside Core (or via the combined default entry point), so that setup stays simple without managing per-Component imports.
21. As a developer building accessible tabs, I want the Tabs Component to style standard ARIA state attributes (`[role="tablist"]`, `[role="tab"][aria-selected="true"]`, `[role="tabpanel"]`) without shipping a JavaScript runtime or teaching ARIA-invalid radio-inside-tab hacks, so that my tabs work cleanly with any framework or progressive-enhancement script.
22. As a developer copy-pasting a Component or Layout recipe into my own stylesheet, I want every recipe to open with the idempotent cascade layer order declaration and state its reliance on Core theme tokens, so that pasting it anywhere—even before Core loads—never inverts cascade priority.
23. As a developer customizing a single Component while importing the Components bundle, I want clear documentation on writing small tweaks in unlayered CSS versus taking full ownership of a copied recipe, so that my overrides never silently lose to bundle load order.
24. As a developer structuring common web pages (such as a three-panel workspace, left/right sidebar, centered prose/docs, sticky header/footer, split-screen, or bento grid), I want a Layouts catalog on the documentation site showing semantic HTML landmarks and copy-pasteable `@layer layout` CSS using modern Flex, Grid, and Container Queries, so that I can build responsive page structures without importing a layout library.
25. As a developer wanting to learn modern CSS, I want the source stylesheets to be clean, commented, Sass-free native CSS read directly by the documentation, paired with "CSS Anatomy" explanations and "breaking out cleanly" guides, so that inspecting the library actively teaches idiomatic Baseline 2024+ CSS.
26. As a developer consuming the package from npm or a CDN, I want clean package entry points for the combined bundle, Core, Components, and optional Colors built with Baseline 2024+ targets (without downleveling modern syntax), so that production consumption is zero-config while source files remain readable.
27. As a maintainer guiding v1 and future work, I want an explicit catalog for each of the four layers (Core, Components, Layouts, Teaching layer) mapping every item against the current codebase, so that boundaries stay disciplined and utility creep cannot return.

## Implementation Decisions

### 1. 3+1 Layered Architecture & Domain Boundaries (ADR 0002)
- **Core**: Distributed as an imported native CSS entry point that opens with the canonical cascade layer declaration (`@layer reset, theme, base, layout, components, utilities;`). Covers standard HTML5 semantic elements and native browser primitives (including native multi-element HTML5 structures such as forms, tables, details/summary, figures, description lists, and navigation lists), minimal top-level landmark defaults (direct header, main, footer, plus subtle bare `<aside>` callout treatment), theme tokens, and curated utilities.
- **Components**: Reusable UI design patterns and ARIA controls not natively provided by HTML (such as cards, tabs, drawers, alerts, badges, switches, and navbars). Distributed for v1 as a single bundled stylesheet entry point with every rule inside `@layer components`, and documented as individual copy-pasteable HTML + CSS recipes. Per-Component package exports are deferred past v1.
- **Layouts**: Distributed exclusively as a copy-paste catalog of real-world page structures in the documentation—never imported as a library stylesheet. Built from semantic HTML landmarks (`<header>`, `<nav>`, `<main>`, `<aside>`, `<footer>`) and modern Flex, Grid, and Container Queries wrapped in `@layer layout`.
- **Teaching layer**: Vertical discipline across all three layers comprising (1) hand-written, commented, Sass-free native CSS source files, (2) annotated "CSS Anatomy" breakdowns on every documented Core primitive, Component, and Layout, and (3) "breaking out cleanly" guides for unlayered user CSS.
- **Standard HTML only**: Drop all hyphen-less custom HTML tag selectors (`<row>`, `<column>`, `<card>`, `<badge>`) in favor of standard classes on valid HTML5 elements.

### 2. Theming Engine & Variable Isolation (ADR 0003)
- Core exposes a minimal set of public semantic theme tokens (brand/status colors, canvas/surface, typography, border radius, base spacing) using `light-dark()` with `:root` defaulting to `color-scheme: light dark` and explicit `[data-theme="light"]` / `[data-theme="dark"]` overrides working on both the document root and nested subtrees.
- **Derived override tokens** (such as hover and muted overrides) are left unset on the root and evaluated at point of use with an automatic fallback computed via `color-mix(in oklch, ...)` toward the contrasting pole. This guarantees both root and subtree base-token overrides recompute derived states automatically without clamping dark surfaces, while setting any derived override token overrides it manually.
- Explicit contrast-pair tokens (`--*-content`) remain defined for semantic intents rather than relying on approximate OKLCH lightness math for WCAG contrast.
- Universal semantic intents and surface modifiers (`.outline`, `.muted`) remain the mechanism for styling elements and Components consistently.
- The 18-hue OKLCH palette is removed from Core and published as an optional separate entry point.
- Prevent custom property inheritance leaks by applying CSS properties directly on base elements (such as headings) and prefixing Component-internal non-cascading variables with `--_*` private names—do not globally register generic custom property names with `@property`.

### 3. Curated Core Utilities, Intrinsic Grid & Capped T-Shirt Scale
- Standardize on a single capped 7-step T-shirt vocabulary (`none`, `xs`, `sm`, `md`, `lg`, `xl`, `2xl`) across spacing, typography, border radius, and Component density, with each domain using its own perceptual scale values underneath.
- Lock concrete spacing tokens (`none`: `0`, `xs`: `0.25rem`, `sm`: `0.5rem`, `md`: `1rem`, `lg`: `1.5rem`, `xl`: `2rem`, `2xl`: `3rem`) exposed as all-sides spacing utilities (`.gap-*`, `.p-*`, `.m-*`) with no directional spacing utility proliferation.
- Keep both Flex (`.row`, `.column`, `.wrap`, `.grow`) and an intrinsic responsive `.grid` primitive (`auto-fit` with a `min(var(--grid-min, 16rem), 100%)` guard) in Core, paired with container/item alignment helpers (`.items-*`, `.content-*`, `.justify-items-*`, `.place-items-*`, `.align-self-*`, `.justify-self-*`), `.col-span-full`, `.w-full`, `.h-full`, semantic intents, surface modifiers, and density modifiers.
- Remove Sass utility generators and non-responsive fixed grid track/span classes (`.grid-cols-1..12`, `.grid-rows-*`, `.col-span-1..4`, `.row-span-1..4`).
- Core utilities are explicitly non-responsive by design (aside from intrinsic `.grid`); breakpoint and container-query responsiveness belongs in Layouts and user CSS.

### 4. Baseline 2024+ Native Interactivity & Production Baselines (ADR 0004)
- Target **Baseline 2024+ evergreen browsers** (`@layer`, `:has()`, `oklch(from ...)`, `color-mix()`, `light-dark()`, native CSS nesting, container queries, subgrid); newer non-Baseline features are strictly optional progressive enhancement.
- Zero JavaScript runtime shipped. Use native `[popover]`, `<dialog>`, and `<details name="...">` for overlays, drawers, modals, dropdowns, and exclusive accordions (dropping hidden checkbox drawer hacks). Use clean ARIA `[role="tablist"]` / `[role="tab"][aria-selected="true"]` / `[role="tabpanel"]` for Tabs (dropping ARIA-invalid radio-inside-tab and hardcoded `:nth-of-type()` hacks).
- **Accessibility**: Unified `:focus-visible` ring token on all interactive elements (never triggered on mouse click), `prefers-reduced-motion` gating smooth scrolling and transitions, and `forced-colors` resilience (including `mask-image` icons with `currentColor`).
- **Typography & prose**: Comfortable prose line measure (`65ch`), fluidly clamped heading sizes so large headings scale cleanly on narrow screens, and `text-wrap: balance` / `text-wrap: pretty`.
- **Forms**: Native semantic styling for forms, fieldsets, legends, labels, help text, and `:user-invalid` / `[aria-invalid="true"]` error states (replacing invalid `label[aria-errormessage]` selectors).
- **Stacking**: Prefer native Top Layer (`<dialog>`, `[popover]`) for overlays and keep `z-index` tokens minimal, using Top Layer vs. `z-index` wars as a Teaching layer topic.

### 5. Copy-Paste Safety, Build Pipeline, Packaging & Catalogs
- Drop Sass completely (remove Sass dependencies, build scripts, and `.scss` sources).
- Hand-written, commented native CSS source modules serve as the readable "source-as-textbook" and single source of truth read directly by the documentation site so the Components bundle and copy-paste recipes never drift.
- Every copy-paste Component and Layout recipe opens with the idempotent layer order header (`@layer reset, theme, base, layout, components, utilities;`) and explicitly notes its dependency on Core theme tokens. Documentation explains the clean override workflow (unlayered CSS for small tweaks when importing the Components bundle; copying the recipe without the bundle or placing overrides unlayered for full ownership).
- Add a root LightningCSS build configured with explicit Baseline 2024+ browser targets so bundled/minified distribution files preserve modern syntax rather than downleveling it.
- Configure explicit package exports exposing the combined default bundle, Core, Components, and optional Colors entry points.
- Align repository vision, architecture, discovery, and agent steering documentation with the 3+1 model, and maintain explicit per-layer catalogs (Core, Components, Layouts, Teaching layer) tagging each item's status against the existing codebase.

## Testing Decisions

### What Makes a Good Test
- Tests validate the **external contracts** of the built distribution bundles, source stylesheets, copy-paste recipes, and package metadata rather than brittle internal selector implementation details.
- Tests enforce architectural invariants that protect consumers: canonical cascade layer order, zero unlayered framework rules, zero `!important`, zero Sass files or dependencies, zero hyphen-less custom tag selectors, zero global `@property` hijacking, zero JS runtime, preservation of Baseline 2024+ syntax under LightningCSS, presence of the public theming/T-shirt/intrinsic-grid contracts, proper `@layer` wrapping with idempotent headers on copy-paste recipes, and accessibility/native-interactivity invariants.

### Modules & Seams to Test
All three seams run under the repository's top-level verification command (`npm run check`):

1. **Root native CSS build (LightningCSS)**: Builds the four public entry points (combined default, Core, Components, optional Colors) with explicit Baseline 2024+ targets, verifying valid native CSS, zero Sass step, and non-downleveled modern CSS features.
2. **Stylesheet, recipe & package contract tests (`node --test`)**: Extends the existing stylesheet test suite to assert external contracts across built bundles, source stylesheets, package exports, and copy-paste Component/Layout recipes (cascade layer order and headers, zero unlayered rules/`!important`/Sass/custom tags/JS runtime, theming and derived override token mechanics, capped 7-step T-shirt spacing scale, intrinsic `.grid` + alignment helpers + `.col-span-full`, removal of fixed-track grid and Sass utility classes, and a11y/native interactivity invariants).
3. **Documentation build (Astro)**: Verifies end-to-end that all docs pages, live previews, and copy-paste Component/Layout snippets (sourced directly from Component CSS files) parse and build cleanly.

### Prior Art
- Existing `node --test` stylesheet tests already assert cascade layer declaration order and `@layer theme` / `--primary` token presence.
- Existing `npm run check` pipeline already integrates TypeScript typechecking, Astro docs build, Prettier formatting checks, and `node --test`.

## Out of Scope

- Per-Component package exports (e.g., importing individual Component CSS files from npm) — deferred past v1; v1 ships a single Components bundle alongside copy-pasteable per-Component recipes in the docs.
- Headless browser visual regression or computed-style tests (e.g., Playwright) — not part of this spec.
- Final interactive gallery UI design for browsing Layouts on the documentation site — catalog definition and copy-paste recipes are in scope; gallery UI polish is separate.
- Legacy browser support prior to Baseline 2024.
- Any JavaScript runtime or framework-specific component wrappers (React, Vue, Svelte, etc.).

## Further Notes

- This spec reflects settled domain terminology in `GLOSSARY.md` and architectural decisions in ADRs 0002, 0003, and 0004.
- Migrating from the existing flat Sass/CSS codebase to the native `src/` → `dist/` Core + Components + Layouts architecture has a wide blast radius across existing stylesheets and docs pages; when breaking this spec into tickets, sequence the migration cleanly (e.g., expand–contract or staged layering) so `npm run check` stays green at every ticket boundary.
