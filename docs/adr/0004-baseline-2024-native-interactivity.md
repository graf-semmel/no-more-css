---
status: accepted
---

# Baseline 2024+ native HTML interactivity and ARIA state over checkbox/radio hacks

Interactive UI patterns in Core and Components rely on native Baseline 2024+ HTML primitives (`[popover]`, `<dialog>`, `<details name="...">`) for zero-JS overlays, drawers, modals, dropdowns, and accordions, and standard ARIA state attributes (`[role="tablist"]`, `[role="tab"][aria-selected="true"]`, `[role="tabpanel"]`) for stateful components like tabs. Hidden `<input type="checkbox">` drawers and `<input type="radio">` nested inside `role="tab"` with hardcoded `:nth-of-type()` rules are dropped.

## Considered Options

- **Hidden checkbox drawers and radio-inside-`role="tab"` `:has(:checked)` state machines**: Work without JavaScript in static HTML, but nesting `<input type="radio">` inside `role="tab"` violates ARIA (`children presentational: true`), fails to sync `aria-selected`, suffers global radio `name` collisions, requires brittle hardcoded `:nth-of-type(1..N)` rules, and lacks Escape-to-close, light-dismiss, Top Layer stacking, and focus return that native `[popover]` and `<dialog>` provide for free.
- **Ship a tiny JS runtime for tabs and interactive widgets**: Solves ARIA state syncing automatically, but breaks the library's zero-JS-runtime contract and introduces framework integration friction.

## Consequences

- Zero-JS overlays, drawers, modals, and exclusive accordions inherit native accessibility, Top Layer stacking (eliminating `z-index` wars), keyboard dismissal, and focus return.
- Tabs remain strictly zero-JS-runtime in the stylesheet: CSS styles the accessible ARIA states while the consuming app (framework state, HTMX, or a small documented snippet) toggles `aria-selected`.
- The library stays honest in its Teaching layer by showcasing real 2024+ web platform primitives rather than ARIA-violating CSS tricks.
