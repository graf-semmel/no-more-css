# 05: Markup-agnostic forms, single-element Core primitives (`switch`, `a[role="button"]`, `[role="group"]`, indeterminate `<progress>`), and non-destructive `.outline`

**What to build:** Complete **Core**'s single-element HTML5/ARIA form and action primitives by moving switches into **Core**, adding link-as-button parity, inline control grouping, and indeterminate progress styling, making forms work identically for both wrapped and sibling label markup without fragile auto-injected field icons, and fixing the outline **Surface modifier** so it preserves asymmetric borders.

**Blocked by:** 02 (Standalone Core kitchen-sink fixture and Playwright + `axe-core` verification seam)

**Status:** done

- [x] Switch checkboxes live directly in **Core** forms (removed from the **Components** bundle and component recipe list, with cross-layer exclusions removed from **Core** form selectors) and respect **Semantic intents**, disabled states, keyboard focus rings, and forced-colors mode.
- [x] Link elements with button role share full visual parity with native buttons across default styling, **Semantic intents**, **Surface modifiers**, hover/focus/disabled states, and control density modifiers.
- [x] Inline control groups join adjacent inputs, selects, and buttons into a single aligned row with clean shared borders and outer corner radii.
- [x] Native progress bars support both determinate values and a reduced-motion-respecting indeterminate state when no value attribute is present.
- [x] Decorative wrapped-label field icons on email, password, tel, url, and number inputs are removed; `<select>` renders its dropdown indicator directly on `<select>` so both wrapped `<label>` and sibling `<label for>` markup work identically, alongside consistent required and helper text behavior.
- [x] Form validation styles invalid states (user-invalid and explicit invalid ARIA state) with danger styling and explicit valid ARIA state with success styling, without prematurely turning untouched fields green.
- [x] The outline **Surface modifier** preserves asymmetric borders (such as an alert's thicker start border) while applying transparent background and intent-colored border styling.
- [x] Rendered Playwright + `axe-core` tests verify wrapped and sibling form behavior, `<select>` indicator presence, validation state styling, switch/button-link/group/progress rendering and interaction, non-destructive outline borders, and WCAG AA compliance across light and dark modes.
- [x] Repository check suite passes green.

## Comments

- Completed in `9b06829` (merged via `feat/core-v1-05-forms-primitives-outline`).
