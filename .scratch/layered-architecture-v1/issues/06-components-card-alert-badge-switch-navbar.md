# 06: Build Layer 2 Components — Card, Alert, Badge, Switch, and Navbar

**What to build:** Deliver the first wave of Layer 2 Components—Card, Alert/Callout, Badge, Switch, and Navbar—as clean, commented, hand-written native CSS modules bundled into the single v1 Components entry point (per ADRs 0002–0004). Each Component uses standard class and semantic HTML/ARIA selectors (zero hyphen-less custom tags), wraps all rules inside `@layer components`, isolates internal sizing via `--_*` private custom properties, consumes Core semantic intents (`.primary`..`.disabled`) and surface modifiers (`.outline`, `.muted`), includes consistent `:focus-visible` and `forced-colors` support, and ships zero JavaScript.

**Blocked by:** 04 (Build Core semantic HTML elements, landmarks, typography, forms, and native primitives)

**Status:** done
**Labels:** ready-for-agent
**Spec:** `.scratch/layered-architecture-v1/spec.md`

- [x] Card (`.card`, padded by default with clean header/footer/full-bleed media handling and no leftover Tailwind variables), Alert (`[role="alert"]`), Badge (`.badge`), Switch (`input[type="checkbox"][role="switch"]`), and Navbar are implemented as clean, commented native CSS modules.
- [x] Every Component wraps all rules in `@layer components`, uses zero `!important`, zero hyphen-less custom tag selectors, zero global `@property` registrations, and `--_*` prefixes for internal non-cascading variables.
- [x] Components respond consistently to Core semantic intents (`.primary`..`.disabled`) and surface modifiers (`.outline`, `.muted`) without component-specific color class multiplication.
- [x] All five Components are bundled into the Components and combined default distribution entry points, pass stylesheet contract tests, and keep `npm run check` green.

## Comments

- Implemented 5 self-contained `@layer components` modules imported by `src/components.css` (also ready for direct docs copy-paste recipes):
  - `src/components/card.css` (`.card`): padded by default (`--_card-padding`, `--_card-gap`, `--_card-radius`), direct `> header` / `> footer` rhythm, full-bleed `> :is(img, picture, video, figure, pre)` with matched corner radii (no `overflow: hidden` so focus rings and popovers are never clipped), zero `--tw-*` or `--rounded-box`.
  - `src/components/alert.css` (`[role="alert"]`): inline-start 4px accent bar, tidy direct heading/paragraph margins, `:focus-visible` on nested links/buttons.
  - `src/components/badge.css` (`.badge`): compact inline-flex pill consuming `--background-color` / `--foreground-color` with `--radius-2xl`.
  - `src/components/switch.css` (`input[type="checkbox"][role="switch"]`): logical `inset-inline-start` thumb slide, `--_*` geometry tokens, `--transition-duration`, `:focus-visible`, disabled state, and full `forced-colors` (`ButtonBorder`, `Highlight`, `HighlightText`).
  - `src/components/navbar.css` (`.navbar`): responsive wrapping flex top nav bar distinct from Core bare `<nav>`, nested `ul`/`ol`/`menu` horizontal flex rows, hover/`[aria-current="page"]` states, `:focus-visible`, and `forced-colors`.
- All 5 consume Core semantic intent context variables (`--background-color`, `--foreground-color`) so `.primary`–`.disabled`, `.outline`, and `.muted` compose cleanly without component-specific color classes.
- Added contract test suite `src/components-wave1.test.ts` reusing `src/stylesheet-contract.ts`.
