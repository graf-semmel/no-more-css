# 01: LightningCSS warning gates, nested-declaration traversal, and CSS hygiene

**What to build:** Harden the repository's LightningCSS compilation and stylesheet contract enforcement so non-throwing LightningCSS warnings fail both the CSS build pipeline and contract analysis, modern nested CSS declarations (including `@starting-style`, nested `@media`, and post-nesting blocks) are fully inspected for `!important` and duplicates, accidental duplicate declarations in source CSS modules fail contract checks without false positives on compiler-emitted vendor prefixes, and documentation-site stylesheets receive full AST-based CSS hygiene enforcement while still permitting unlayered consumer overrides.

**Blocked by:** None (can start immediately)

**Status:** done

- [x] Both single-string CSS transforms and file bundling in the CSS build pipeline throw a descriptive error (including filename and line/column when available) on any non-empty LightningCSS warnings list
- [x] The stylesheet contract analyzer also fails on any non-empty LightningCSS warnings list so standalone **Core**, **Component**, **Layout** recipe, and documentation CSS modules get warning enforcement
- [x] Unit tests cover the warning-assertion helper (empty list passes; populated warnings throw with file and location details) and confirm all four distribution entry points compile with zero warnings
- [x] Rule traversal in the stylesheet contract analyzer inspects LightningCSS `nested-declarations` nodes in addition to `style` and `keyframes` nodes, closing the `!important` and duplicate-declaration blind spot inside `@starting-style`, nested `@media`, and post-nesting declaration blocks
- [x] Duplicate-declaration detection keys by both vendor prefix (reading both parsed and unparsed vendor-prefix AST fields) and property name across regular and `!important` declarations, catching duplicate standard and custom properties within a single block while permitting vendor-prefixed/unprefixed pairs (such as `-webkit-backdrop-filter` alongside `backdrop-filter`) and same-property overrides in nested child selectors
- [x] Source-module duplicate-declaration checks run on **Core** modules, **Component** modules, **Layout** recipe sources, and documentation stylesheets, without flagging compiler-injected vendor fallbacks in built distribution bundles
- [x] Synthetic fixture tests verify `nested-declarations` enforcement and duplicate-declaration detection (both positive and negative cases, including `@starting-style`, `@keyframes`, vendor-prefixed pairs, and nested child rules)
- [x] A repository contract test enforces AST-based CSS hygiene (zero `!important`, zero global `@property`, zero hyphen-less custom HTML tag selectors, zero duplicate declarations, zero LightningCSS warnings) on non-recipe documentation stylesheets while continuing to allow unlayered top-level consumer overrides
- [x] The redundant CSS-file regular-expression check for hyphen-less custom tags is removed from documentation recipe tests while preserving Astro HTML markup checks
- [x] The full repository gate (`npm run check`) passes cleanly

## Comments

- Implemented and merged on `feat/tooling-oxc-and-css-contracts` in `02fa7de` (review fixes in `6e25bc4`).
