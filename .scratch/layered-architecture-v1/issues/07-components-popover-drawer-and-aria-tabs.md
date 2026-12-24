# 07: Build Layer 2 Components — Popover Drawer and ARIA Tabs

**What to build:** Deliver the interactive Layer 2 Components—a native `[popover]` / `<dialog>` Drawer and accessible ARIA Tabs—as clean, commented, hand-written native CSS modules bundled into the single v1 Components entry point (per ADR 0004). Replace the legacy hidden-checkbox drawer hack with a zero-JS native `[popover]` / `<dialog>` drawer leveraging the browser Top Layer, Escape-to-close, light-dismiss, and focus return. Replace the legacy ARIA-invalid radio-inside-tab and hardcoded `:nth-of-type()` hack with clean ARIA state styling (`[role="tablist"]`, `[role="tab"][aria-selected="true"]`, `[role="tabpanel"]`) requiring zero JS runtime from the library.

**Blocked by:** 04 (Build Core semantic HTML elements, landmarks, typography, forms, and native primitives)

**Status:** done
**Labels:** ready-for-agent
**Spec:** `.scratch/layered-architecture-v1/spec.md`

- [x] Drawer Component styles native `[popover]` / `<dialog>` drawers using Top Layer stacking, smooth `prefers-reduced-motion`-gated transitions, and `:focus-visible` rings, with zero hidden checkbox input hacks and zero bare `<aside>` hijacking.
- [x] Tabs Component styles standard `[role="tablist"]`, `[role="tab"][aria-selected="true"]`, and `[role="tabpanel"]` markup cleanly across Core semantic intents, with zero `<input type="radio">` inside `role="tab"` and zero hardcoded `:nth-of-type()` panel coupling.
- [x] Both Components wrap all rules in `@layer components`, use `--_*` private variables where needed, ship zero JS runtime, and are included in the Components and combined default distribution entry points.
- [x] Contract tests assert the native drawer and ARIA tab contracts (and absence of legacy checkbox/radio hacks), and `npm run check` passes.

## Comments

- Implemented `src/components/drawer.css` and `src/components/tabs.css` (both wrapped in `@layer components`, self-contained, source-as-textbook commented for Ticket 08 recipe reuse) and imported them in `src/components.css`.
- **Drawer (`src/components/drawer.css`):** targets `:is([popover], dialog).drawer` in native Top Layer (zero `z-index`, zero checkbox hack, zero bare `<aside>` hijacking), scopes `display: flex` to `:is(:popover-open, [open])` so closed drawers remain hidden, uses `--_drawer-*` private tokens, `@starting-style` + `allow-discrete` transitions gated by `var(--transition-duration)`, `.end` placement modifier, `::backdrop`, `:focus-visible`, and `forced-colors` support.
- **Tabs (`src/components/tabs.css`):** styles `[role="tablist"]`, `[role="tab"]`, `[aria-selected="true"]`, and `[role="tabpanel"]` with zero `<input type="radio">` inside `role="tab"` and zero `:nth-of-type()` panel coupling; uses `--_tab-*` private tokens, consumes Core semantic intent `--background-color` (fallback `--primary`), supports `[aria-orientation="vertical"]`, `[hidden]`, disabled states, `var(--transition-duration)`, `:focus-visible`, and `forced-colors`.
- Added contract tests in `src/components-interactive.test.ts` (reusing `src/stylesheet-contract.ts`).
