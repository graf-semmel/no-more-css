# 07: Build Layer 2 Components — Popover Drawer and ARIA Tabs

**What to build:** Deliver the interactive Layer 2 Components—a native `[popover]` / `<dialog>` Drawer and accessible ARIA Tabs—as clean, commented, hand-written native CSS modules bundled into the single v1 Components entry point (per ADR 0004). Replace the legacy hidden-checkbox drawer hack with a zero-JS native `[popover]` / `<dialog>` drawer leveraging the browser Top Layer, Escape-to-close, light-dismiss, and focus return. Replace the legacy ARIA-invalid radio-inside-tab and hardcoded `:nth-of-type()` hack with clean ARIA state styling (`[role="tablist"]`, `[role="tab"][aria-selected="true"]`, `[role="tabpanel"]`) requiring zero JS runtime from the library.

**Blocked by:** 04 (Build Core semantic HTML elements, landmarks, typography, forms, and native primitives)

**Status:** ready
**Labels:** ready-for-agent
**Spec:** `.scratch/layered-architecture-v1/spec.md`

- [ ] Drawer Component styles native `[popover]` / `<dialog>` drawers using Top Layer stacking, smooth `prefers-reduced-motion`-gated transitions, and `:focus-visible` rings, with zero hidden checkbox input hacks and zero bare `<aside>` hijacking.
- [ ] Tabs Component styles standard `[role="tablist"]`, `[role="tab"][aria-selected="true"]`, and `[role="tabpanel"]` markup cleanly across Core semantic intents, with zero `<input type="radio">` inside `role="tab"` and zero hardcoded `:nth-of-type()` panel coupling.
- [ ] Both Components wrap all rules in `@layer components`, use `--_*` private variables where needed, ship zero JS runtime, and are included in the Components and combined default distribution entry points.
- [ ] Contract tests assert the native drawer and ARIA tab contracts (and absence of legacy checkbox/radio hacks), and `npm run check` passes.
