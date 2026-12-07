# 10: Build Layer 3 copy-paste Layouts catalog and documentation

**What to build:** Deliver the Layer 3 Layouts catalog as copy-paste-only semantic HTML + modern CSS recipes on the documentation site (never distributed as an imported library stylesheet, per ADR 0002). Author 6–8 canonical real-world page structures—such as three-panel workspace, left/right sidebar, centered prose/docs, sticky header and footer, split-screen, and dashboard bento grid—where page structure is legible directly in semantic HTML landmarks (`<header>`, `<nav>`, `<main>`, `<aside>`, `<footer>`) and responsive behavior is powered by modern Flex, Grid, Subgrid, and Container Queries wrapped in `@layer layout` with the idempotent cascade layer order header.

**Blocked by:** 01 (Align vision docs and establish per-layer catalogs), 08 (Migrate documentation site to native Core + Components and standard HTML)

**Status:** ready
**Labels:** ready-for-agent
**Spec:** `.scratch/layered-architecture-v1/spec.md`

- [ ] At least 6 canonical real-world Layout recipes (covering three-panel workspace, left/right sidebar, centered prose/docs, sticky header/footer, split-screen, and dashboard bento grid) are published on the documentation site with live previews and copy-pasteable semantic HTML + CSS.
- [ ] Every Layout recipe uses valid semantic HTML landmarks, opens with `@layer reset, theme, base, layout, components, utilities;`, wraps all layout rules in `@layer layout`, notes its reliance on Core theme tokens, and handles responsiveness via intrinsic Grid/Flex, `@container`, or `@media` queries with zero `!important`.
- [ ] Layouts are not bundled into any imported npm distribution entry point.
- [ ] Contract tests verify every Layout recipe's idempotent `@layer` header, `@layer layout` wrapping, and zero `!important`, and `npm run check` passes cleanly.
