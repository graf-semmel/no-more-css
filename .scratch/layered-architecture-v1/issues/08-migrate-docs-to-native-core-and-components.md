# 08: Migrate documentation site to native Core + Components and standard HTML

**What to build:** Switch the documentation site from the legacy Sass entry point to the new native Core and Components entry points (migrate phase of expand–contract). Update existing documentation pages and previews to use valid standard HTML classes (removing hyphen-less custom tags and deleted legacy utility classes), adopt the capped 7-step T-shirt spacing scale, update theme previews for `color-scheme` / `[data-theme]` and derived override tokens, and present single-source-of-truth Component copy-paste recipes read directly from the Component CSS modules—prepended with the idempotent `@layer reset, theme, base, layout, components, utilities;` header, noting their Core theme token dependency, and documenting unlayered override vs. full-ownership customization.

**Blocked by:** 01 (Align vision docs and establish per-layer catalogs), 04 (Build Core semantic HTML elements, landmarks, typography, forms, and native primitives), 05 (Build Core utilities — flex, intrinsic grid, alignment helpers, and capped T-shirt spacing), 06 (Build Layer 2 Components — Card, Alert, Badge, Switch, and Navbar), 07 (Build Layer 2 Components — Popover Drawer and ARIA Tabs)

**Status:** done
**Labels:** ready-for-agent
**Spec:** `.scratch/layered-architecture-v1/spec.md`

- [x] Documentation layout imports the new native CSS entry points instead of the legacy Sass entry point.
- [x] All documentation pages and previews use standard valid HTML classes (`.row`, `.column`, `.card`, `.badge`, `.grid`, capped T-shirt spacing, native `[popover]`/`<dialog>`/`<details>`, ARIA tabs) with zero hyphen-less custom tags or removed legacy utilities.
- [x] Component documentation displays copy-pasteable HTML and CSS read directly from the Component CSS source modules, automatically opening with `@layer reset, theme, base, layout, components, utilities;`, stating reliance on Core theme tokens, and explaining how to override imported Components in unlayered CSS vs. taking full ownership.
- [x] Contract tests verify copy-paste Component snippets carry the idempotent `@layer` header, and `npm run check` (including the Astro docs build) passes cleanly.

## Comments

- **Migrated `docs/` to native Core + Components (`feat/08-migrate-docs`):**
  - Switched `docs/src/layouts/Layout.astro` from `@acss/all.scss` to `@acss/index.css` (and imported optional `@acss/colors.css` in `docs/src/pages/theme.astro` for the 18-hue palette swatches). Zero `.scss` or legacy flat `@acss/*.css` imports remain in `docs/src/`.
  - Replaced all hyphen-less custom tags (`<row>`, `<column>`, `footer row section`), radio-inside-`role="tab"` hacks (`Preview.astro`, `layout.astro`), `label[aria-errormessage]` (`form.astro`), uppercase density classes, and legacy tokens (`--dim-*`, `--border-radius`, `--font-4xl`, bare `--foreground`) with Core v1 classes and tokens.
  - Added single-source-of-truth recipe helper `docs/src/lib/component-recipes.ts` (`listComponentNames`, `formatComponentRecipeCss`, `loadComponentRecipeCss`) reading `src/components/*.css` directly from disk and idempotently prepending `@layer reset, theme, base, layout, components, utilities;`.
  - Added `docs/src/pages/components.astro` documenting all 7 v1 Components (Card, Alert, Badge, Switch, Navbar, Drawer, Tabs) with live previews, copy-paste recipes, Core theme token dependency note, and unlayered override vs. full-ownership guidance.
  - Added contract tests in `src/docs-recipes.test.ts` (reusing `src/stylesheet-contract.ts`) covering recipe integrity, header idempotency, zero `.scss`/legacy imports, zero hyphen-less custom tags, zero radio-inside-tab / `label[aria-errormessage]` hacks, and zero removed legacy tokens.
  - Left `.scss` files and `sass` dependencies untouched for Ticket `09`.
