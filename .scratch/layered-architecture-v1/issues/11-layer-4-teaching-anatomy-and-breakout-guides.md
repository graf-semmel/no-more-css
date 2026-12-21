# 11: Build Layer 4 Teaching layer — "CSS Anatomy" annotations and "Breaking out cleanly" guides

**What to build:** Deliver the vertical Teaching layer across the documentation site so developers using Core, Components, and Layouts actively learn idiomatic Baseline 2024+ CSS. Add concise "CSS Anatomy" breakdowns across Core, Component, and Layout documentation pages explaining which modern CSS feature powers each piece (cascade layers, `color-mix(in oklch, ...)`, derived override tokens, `light-dark()` + `color-scheme`, intrinsic `.grid`, Top Layer vs. `z-index` wars, native `[popover]`/`<dialog>`/`<details>`, and Container Queries) and which antipattern it avoids. Publish dedicated "Breaking out cleanly" guides showing how to write unlayered custom CSS on top of the framework without specificity wars or `!important`.

**Blocked by:** 08 (Migrate documentation site to native Core + Components and standard HTML), 10 (Build Layer 3 copy-paste Layouts catalog and documentation)

**Status:** ready
**Labels:** ready-for-agent
**Spec:** `.scratch/layered-architecture-v1/spec.md`

- [ ] Every documented Core feature group, Component, and Layout includes a concise "CSS Anatomy" breakdown explaining the Baseline 2024+ CSS feature(s) used and the antipattern avoided.
- [ ] Dedicated "Breaking out cleanly" guides demonstrate overriding Core and imported Components with unlayered CSS, scoping overrides cleanly, and integrating copy-paste `@layer` recipes (including Astro scoped styles / global CSS guidance).
- [ ] Source CSS files across Core and Components include clear, concise comments explaining non-obvious modern CSS decisions (source-as-textbook standard).
- [ ] Documentation terminology matches the domain glossary consistently, and `npm run check` passes cleanly.
