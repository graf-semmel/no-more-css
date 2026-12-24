# 11: Build Layer 4 Teaching layer — "CSS Anatomy" annotations and "Breaking out cleanly" guides

**What to build:** Deliver the vertical Teaching layer across the documentation site so developers using Core, Components, and Layouts actively learn idiomatic Baseline 2024+ CSS. Add concise "CSS Anatomy" breakdowns across Core, Component, and Layout documentation pages explaining which modern CSS feature powers each piece (cascade layers, `color-mix(in oklch, ...)`, derived override tokens, `light-dark()` + `color-scheme`, intrinsic `.grid`, Top Layer vs. `z-index` wars, native `[popover]`/`<dialog>`/`<details>`, and Container Queries) and which antipattern it avoids. Publish dedicated "Breaking out cleanly" guides showing how to write unlayered custom CSS on top of the framework without specificity wars or `!important`.

**Blocked by:** 08 (Migrate documentation site to native Core + Components and standard HTML), 10 (Build Layer 3 copy-paste Layouts catalog and documentation)

**Status:** done
**Labels:** ready-for-agent
**Spec:** `.scratch/layered-architecture-v1/spec.md`

- [x] Every documented Core feature group, Component, and Layout includes a concise "CSS Anatomy" breakdown explaining the Baseline 2024+ CSS feature(s) used and the antipattern avoided.
- [x] Dedicated "Breaking out cleanly" guides demonstrate overriding Core and imported Components with unlayered CSS, scoping overrides cleanly, and integrating copy-paste `@layer` recipes (including Astro scoped styles / global CSS guidance).
- [x] Source CSS files across Core and Components include clear, concise comments explaining non-obvious modern CSS decisions (source-as-textbook standard).
- [x] Documentation terminology matches the domain glossary consistently, and `npm run check` passes cleanly.

## Comments

- **Built Layer 4 Teaching layer (`feat/11-layer-4-teaching`):**
  - Added reusable `docs/src/components/CssAnatomy.astro` (styled via `.css-anatomy` helper in `docs/src/index.css`) wrapping Core's semantic `<aside>` callout with `feature`, `avoids`, optional `code`, and slot content.
  - Added `<CssAnatomy>` breakdowns across every documented Core, Component, and Layout page: `theme.astro` (`color-scheme`, `light-dark()`, `color-mix(in oklch, ...)`, Derived override tokens), `typo.astro` (fluid `clamp()`, `text-wrap: balance`/`pretty`, `65ch` measure, direct properties), `form.astro` (`:has()`, `:user-invalid`/`[aria-invalid="true"]`, `mask-image` + `currentColor`), `interactive.astro` (Semantic intents, Surface modifiers, `:focus-visible`, native `<details name>`, `[popover]`, `<dialog>`, Top Layer vs. `z-index`), `layout.astro` (intrinsic `.grid` with `auto-fit`/`minmax(min(...))`, capped 7-step T-shirt spacing), `components.astro` (`@layer components` before `@layer utilities`, `--_*` private variables, `@starting-style` + `allow-discrete`, `[aria-selected="true"]`), and `layouts.astro` (`@layer layout`, semantic landmarks, `@container`, `subgrid`, `grid-template-areas`, `100dvh`).
  - Added `docs/src/pages/breaking-out.astro` (linked from header & footer nav in `docs/src/layouts/Layout.astro`) covering unlayered CSS precedence without `!important`, token and Derived override token overrides, scoped overrides, copy-paste `@layer` recipe integration, and Astro `<style>` vs. `<style is:global>` guidance.
  - Audited `src/core/*.css` and `src/components/*.css`: all modules already carry header + rationale source-as-textbook comments; no CSS behavior was changed.
  - Added contract tests in `src/teaching-layer.test.ts` covering `CssAnatomy.astro`, page coverage, Baseline 2024+ topic coverage, `/breaking-out` guide and nav link, deprecated glossary terms, and source-as-textbook comment presence. `npm run check` green (74/74 tests, 9 Astro pages).
