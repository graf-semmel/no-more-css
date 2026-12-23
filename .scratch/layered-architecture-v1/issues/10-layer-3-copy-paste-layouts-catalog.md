# 10: Build Layer 3 copy-paste Layouts catalog and documentation

**What to build:** Deliver the Layer 3 Layouts catalog as copy-paste-only semantic HTML + modern CSS recipes on the documentation site (never distributed as an imported library stylesheet, per ADR 0002). Author 6–8 canonical real-world page structures—such as three-panel workspace, left/right sidebar, centered prose/docs, sticky header and footer, split-screen, and dashboard bento grid—where page structure is legible directly in semantic HTML landmarks (`<header>`, `<nav>`, `<main>`, `<aside>`, `<footer>`) and responsive behavior is powered by modern Flex, Grid, Subgrid, and Container Queries wrapped in `@layer layout` with the idempotent cascade layer order header.

**Blocked by:** 01 (Align vision docs and establish per-layer catalogs), 08 (Migrate documentation site to native Core + Components and standard HTML)

**Status:** done
**Labels:** ready-for-agent
**Spec:** `.scratch/layered-architecture-v1/spec.md`

- [x] At least 6 canonical real-world Layout recipes (covering three-panel workspace, left/right sidebar, centered prose/docs, sticky header/footer, split-screen, and dashboard bento grid) are published on the documentation site with live previews and copy-pasteable semantic HTML + CSS.
- [x] Every Layout recipe uses valid semantic HTML landmarks, opens with `@layer reset, theme, base, layout, components, utilities;`, wraps all layout rules in `@layer layout`, notes its reliance on Core theme tokens, and handles responsiveness via intrinsic Grid/Flex, `@container`, or `@media` queries with zero `!important`.
- [x] Layouts are not bundled into any imported npm distribution entry point.
- [x] Contract tests verify every Layout recipe's idempotent `@layer` header, `@layer layout` wrapping, and zero `!important`, and `npm run check` passes cleanly.

## Comments

- **Built Layer 3 copy-paste Layouts catalog (`feat/10-layer-3-layouts`):**
  - Added 7 canonical recipes under `docs/src/layouts/recipes/` (never under `src/` or `dist/`): `three-panel-workspace.css`, `left-sidebar.css`, `right-sidebar.css`, `centered-prose-docs.css`, `sticky-header-footer.css`, `split-screen.css`, and `dashboard-bento-grid.css`. Every recipe opens with `@layer reset, theme, base, layout, components, utilities;`, wraps all rules exclusively in `@layer layout`, consumes Core theme tokens, uses Grid/Subgrid/`@container`/`100dvh`/`minmax(0, 1fr)`, and has zero `!important`.
  - Added `docs/src/lib/layout-recipes.ts` (`CANONICAL_LAYER_HEADER`, `listLayoutNames`, `formatLayoutRecipeCss`, `loadLayoutRecipeCss`) mirroring `docs/src/lib/component-recipes.ts`.
  - Added `docs/src/pages/layouts.astro` with live previews (framed via `.layout-preview-frame` in `docs/src/index.css`) and copy-pasteable semantic HTML + CSS tabs, and linked `/layouts` from header and footer nav in `docs/src/layouts/Layout.astro`.
  - Added contract tests in `src/layouts-recipes.test.ts` verifying recipe discovery, idempotent header, `@layer layout`-only wrapping, Core token usage, zero `!important`, absence from `src/` and `dist/`, and docs page landmarks/links.
  - Downstream note (Ticket `11`): Teaching layer guides can reference `/layouts` and the recipes under `docs/src/layouts/recipes/` directly for `@container`, `subgrid`, and `grid-template-areas` anatomy examples.
