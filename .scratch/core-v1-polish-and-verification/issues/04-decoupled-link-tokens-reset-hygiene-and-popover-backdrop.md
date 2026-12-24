# 04: Decoupled `--link` / `--link-hover` tokens, reset/typography hygiene, and non-modal `[popover]` backdrop

**What to build:** Ensure inline links are unmistakable, accessible, and independently themeable alongside **Core**'s neutral monochrome primary palette, fix inline `<svg>` and container first-child heading rhythm in the reset and typography baseline, and separate modal `<dialog>` backdrops from non-modal `[popover]` overlays.

**Blocked by:** 02 (Standalone Core kitchen-sink fixture and Playwright + `axe-core` verification seam)

**Status:** done

- [x] **Core** retains a neutral monochrome primary token pair while introducing a dedicated link token (defaulting to the info accent) and an unset link-hover **Derived override token** evaluated at point of use via OKLCH color mixing, paired with a subtle underline on inline links.
- [x] Overriding the link token (including pointing it to the primary token) on the document root or a nested subtree automatically recomputes hover color without clamping dark surfaces.
- [x] Inline `<svg>` elements flow inline inside prose, links, buttons, and badges while preserving responsive maximum inline sizing.
- [x] First-child headings inside containers have zero top margin, and `sub`/`sup` elements do not distort surrounding line height.
- [x] Dimmed, blurred modal backdrop styling applies to `<dialog>` only, leaving `[popover]` non-modal with a transparent backdrop by default.
- [x] Rendered Playwright + `axe-core` tests verify link contrast and visible hover color shift across light, dark, and inverted subtrees, inline `<svg>` flow, zero first-child heading top margin, and `<dialog>` vs. `[popover]` backdrop separation.
- [x] Repository check suite passes green.

## Comments

- Implemented in `72386b1` (branch `feat/core-v1-04-tokens-reset-overlays`, HEAD `e8811f4`).
