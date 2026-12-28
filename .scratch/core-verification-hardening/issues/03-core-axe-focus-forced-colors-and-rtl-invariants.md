# 03: Core full-document axe-core, focus-visible, forced-colors, and RTL invariants

**What to build:** Close the document-wide and accessibility-mode blind spots in the **Core** rendered browser test suite (staying on the unified `node --test` runner) by making full-document WCAG AA `axe-core` checks strictly fail across both desktop and mobile viewports and adding real-browser invariants for keyboard `:focus-visible`, OS `forced-colors`, and right-to-left (`dir="rtl"`) layout—fixing any genuine **Core** CSS bugs exposed in the same pass.

**Blocked by:** None (can start immediately)

**Status:** done

- [x] The document-wide `axe-core` rendered smoke check strictly asserts zero WCAG AA violations across both desktop and mobile viewports in light and dark themes (removing the non-failing console-log fallback).
- [x] Rendered browser tests verify that navigating interactive **Core** controls via keyboard `Tab` produces a visible `:focus-visible` outline while pointer clicks leave focus visually quiet.
- [x] Rendered browser tests under emulated `forced-colors: active` verify that `:focus-visible` outlines and `.outline` / `.muted` **Surface modifier** boundaries remain visibly styled in high-contrast mode.
- [x] Rendered browser tests under `dir="rtl"` verify that logical-property styling in **Core** (including content aside start borders, horizontal header navigation flow, and inline `[role="group"]` control ordering and outer radii) mirrors accurately with zero horizontal overflow across mobile and desktop viewports.
- [x] Any real **Core** stylesheet accessibility, focus, contrast, or RTL defect uncovered by these assertions is fixed directly in **Core** CSS rather than weakening or skipping checks, and `npm run check` passes cleanly inside the sandbox.

## Comments

- Implemented and merged on `feat/core-verification-hardening` in `ef88d13` / `daf65ba`.
