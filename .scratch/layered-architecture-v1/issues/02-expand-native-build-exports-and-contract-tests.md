# 02: Expand native CSS build pipeline, package exports, and stylesheet contract test harness

**What to build:** Establish the new native CSS build and package contract beside the existing legacy Sass setup (expand phase of expand–contract) so CI stays green while Core and Components are built. Add a root LightningCSS build configured with explicit Baseline 2024+ browser targets emitting bundled and minified distribution stylesheets for the combined default entry point, Core, Components, and optional Colors; configure explicit package exports; wire the root build into `npm run check`; and build a reusable `node --test` stylesheet contract test harness ready to enforce cascade layer order, zero unlayered rules, zero `!important`, zero hyphen-less custom tag selectors, zero JS runtime, and non-downleveled Baseline 2024+ CSS syntax.

**Blocked by:** None (can start immediately)

**Status:** done
**Labels:** ready-for-agent
**Spec:** `.scratch/layered-architecture-v1/spec.md`

- [x] Running the root CSS build produces distribution bundles for the combined default, Core, Components, and optional Colors entry points using LightningCSS with explicit Baseline 2024+ targets (preserving `@layer`, `light-dark()`, `color-mix()`, `:has()`, and native nesting without downleveling).
- [x] Package metadata declares valid exports for the combined default, Core, Components, and optional Colors entry points, and fixes broken legacy entry-point metadata.
- [x] The root CSS build is wired into `npm run check`.
- [x] Stylesheet contract tests via `node --test` validate the new entry points' canonical `@layer reset, theme, base, layout, components, utilities;` header, zero unlayered rules, zero `!important`, zero hyphen-less custom tag selectors, and zero JS runtime.
- [x] Existing documentation build and legacy Sass tests remain intact so `npm run check` passes completely green.

## Comments

- Completed in PR #23 (`9bd7a82`).
