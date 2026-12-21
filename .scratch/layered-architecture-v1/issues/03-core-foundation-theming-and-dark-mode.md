# 03: Build Core foundation — reset, theming engine, derived override tokens, and dark mode

**What to build:** Implement Core's `@layer reset` and `@layer theme` foundations plus the decoupled optional 18-hue OKLCH Colors entry point (per ADR 0003). Deliver a minimal set of public semantic theme tokens using `light-dark()` with `:root` defaulting to `color-scheme: light dark` and explicit `[data-theme="light"]` / `[data-theme="dark"]` overrides working on both the document root and nested subtrees. Implement derived override tokens left unset on the root and evaluated at point of use via `color-mix(in oklch, ...)` toward the contrasting pole, explicit `--*-content` contrast pairs, universal semantic intent and surface modifier rules, and accessibility baseline tokens for unified `:focus-visible` rings, `prefers-reduced-motion`, and `forced-colors`.

**Blocked by:** 02 (Expand native CSS build pipeline, package exports, and stylesheet contract test harness)

**Status:** ready
**Labels:** ready-for-agent
**Spec:** `.scratch/layered-architecture-v1/spec.md`

- [ ] Core opens with `@layer reset, theme, base, layout, components, utilities;` and places reset and theme rules strictly inside their designated layers with zero `!important`.
- [ ] Public semantic theme tokens use `light-dark()` with `:root { color-scheme: light dark; }`, and `[data-theme="light"]` / `[data-theme="dark"]` work on both the root and nested subtrees.
- [ ] Derived override tokens (such as hover and muted overrides) are unset on `:root` and resolved at point of use via `color-mix(in oklch, ...)` so both root and subtree base-token overrides recompute cleanly without dark-surface clamping, while manual overrides win when set.
- [ ] Explicit `--*-content` contrast pairs and universal semantic intents (`.primary`, `.secondary`, `.success`, `.danger`, `.warning`, `.info`, `.surface`, `.disabled`) plus surface modifiers (`.outline`, `.muted`) are defined cleanly.
- [ ] Unified `:focus-visible` ring, `prefers-reduced-motion` gating for smooth scroll/transitions, and `forced-colors` baseline rules are included.
- [ ] The 18-hue OKLCH palette is excluded from Core and ships cleanly in the optional Colors entry point.
- [ ] Contract tests cover the theming, dark-mode, derived override token, and optional Colors invariants, and `npm run check` passes.
