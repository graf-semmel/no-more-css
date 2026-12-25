---
status: accepted
---

# Undefined-override hooks, `color-mix(in oklch, ...)`, and `color-scheme` for theming

Core exposes a minimal set of semantic theme variables (`--primary`, `--link`, `--background`, `--surface`, `--radius`, `--font-sans`, etc.) using `light-dark()` with `:root { color-scheme: light dark; }` and `[data-theme="light" | "dark"]` overrides on `<html>` or any nested subtree. Derived state tokens (`--primary-hover`, `--primary-muted`, `--link-hover`, etc.) are left unset on `:root` and evaluated at point of use via `var(--<token>, color-mix(in oklch, ...))` rather than declared as derived values on `:root`.

## Considered Options

- **Declare derived tokens on `:root` via `oklch(from var(--primary) calc(l + var(--accent-delta)) c h)`**: Unregistered custom properties substitute `var()` at declaration time, so overriding `--primary` on any subtree (`<section>`, `[data-theme="dark"]`, or a single element) fails to recompute `--primary-hover`. In addition, fixed lightness deltas clamp dark brand colors (such as near-black surfaces) to pure black, and `light-dark()` only accepts `<color>` values rather than numeric deltas.
- **Keep the 18-hue (~200 token) color palette inside Core**: Bloats Core and obscures the minimal-variable theming story; moving the palette to an optional `no-more-css/colors` entry point preserves access without taxing default users.
- **Compute automatic foreground text contrast via OKLCH lightness math**: `contrast-color()` is not Baseline 2024, and OKLCH lightness thresholds fail WCAG AA on saturated mid-tones (greens, oranges, yellows). Explicit `--*-content` contrast pairs remain required.

## Consequences

- Overriding `--primary` on `:root` or any nested subtree automatically recomputes hover and muted states without clamping on dark surfaces, while setting `--primary-hover` anywhere still overrides it manually.
- Hover derivations (`--link-hover`, `.outline:hover`, and solid button hover) use `color-mix(in oklch, ...)`. `.muted` (and `.muted:hover`) intentionally uses Cartesian `color-mix(in oklab, ...)` when mixing chromatic intents with neutral `--background` / `--background-content` tokens to avoid polar hue rotation (for example, green rotating toward pink or blue).
- Inline links are decoupled from monochrome `--primary` via `--link` (defaulting to `var(--info)`) with an unset `--link-hover` Derived override token evaluated at point of use via OKLCH `color-mix()` toward `--background-content`. Setting `--link: var(--primary)` on `:root` or any subtree opts into brand-colored links and automatically recomputes hover contrast.
- Sites automatically adapt to OS light/dark preference by default unless locked with `data-theme="light"` or `data-theme="dark"`.
- Component-internal non-cascading variables use `--_*` private prefixes (and base typography sets CSS properties directly) instead of globally registering generic names with `@property { inherits: false }`.
