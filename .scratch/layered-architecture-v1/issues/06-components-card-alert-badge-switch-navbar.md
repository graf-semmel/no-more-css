# 06: Build Layer 2 Components — Card, Alert, Badge, Switch, and Navbar

**What to build:** Deliver the first wave of Layer 2 Components—Card, Alert/Callout, Badge, Switch, and Navbar—as clean, commented, hand-written native CSS modules bundled into the single v1 Components entry point (per ADRs 0002–0004). Each Component uses standard class and semantic HTML/ARIA selectors (zero hyphen-less custom tags), wraps all rules inside `@layer components`, isolates internal sizing via `--_*` private custom properties, consumes Core semantic intents (`.primary`..`.disabled`) and surface modifiers (`.outline`, `.muted`), includes consistent `:focus-visible` and `forced-colors` support, and ships zero JavaScript.

**Blocked by:** 04 (Build Core semantic HTML elements, landmarks, typography, forms, and native primitives)

**Status:** ready
**Labels:** ready-for-agent
**Spec:** `.scratch/layered-architecture-v1/spec.md`

- [ ] Card (`.card`, padded by default with clean header/footer/full-bleed media handling and no leftover Tailwind variables), Alert (`[role="alert"]`), Badge (`.badge`), Switch (`input[type="checkbox"][role="switch"]`), and Navbar are implemented as clean, commented native CSS modules.
- [ ] Every Component wraps all rules in `@layer components`, uses zero `!important`, zero hyphen-less custom tag selectors, zero global `@property` registrations, and `--_*` prefixes for internal non-cascading variables.
- [ ] Components respond consistently to Core semantic intents (`.primary`..`.disabled`) and surface modifiers (`.outline`, `.muted`) without component-specific color class multiplication.
- [ ] All five Components are bundled into the Components and combined default distribution entry points, pass stylesheet contract tests, and keep `npm run check` green.
