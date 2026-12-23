# 04: Build Core semantic HTML elements, landmarks, typography, forms, and native primitives

**What to build:** Implement Core's `@layer base` styling for standard HTML5 semantic elements and native browser primitives (per ADRs 0002–0004). Provide safe, minimal top-level landmark defaults (direct header, main, and footer, plus subtle bare `<aside>` callouts that never hijack nested tags), refined prose typography (`65ch` measure, fluidly clamped headings, `text-wrap: balance` / `pretty`, direct CSS properties without variable leaks), links, lists, tables, code blocks, buttons, semantic forms (`<form>`, `<fieldset>`, `<legend>`, `<label>`, help text, `:user-invalid` / `[aria-invalid="true"]` validation without invalid `label[aria-errormessage]`, theme-adaptive `mask-image` icons with `currentColor`), and native interactive primitives (`<details>`, `<dialog>`, `[popover]`, `<progress>`, `<meter>`) relying on native Top Layer stacking.

**Blocked by:** 03 (Build Core foundation — reset, theming engine, derived override tokens, and dark mode)

**Status:** ready
**Labels:** ready-for-agent
**Spec:** `.scratch/layered-architecture-v1/spec.md`

- [ ] Bare structural tags (`<header>`, `<footer>`, `<aside>`, `<section>`) remain safe anywhere in the DOM, with page-level landmark defaults scoped to top-level landmarks and bare `<aside>` styled only as a gentle content callout.
- [ ] Typography sets CSS properties directly on headings (zero `--font-size`/`--font-weight` leaks into nested controls), uses fluid `clamp()` sizing, comfortable `65ch` prose measure, and `text-wrap: balance` / `pretty`, and keeps inline emphasis tags (`<b>`, `<strong>`, `<em>`) theme-safe without forced brand violet.
- [ ] Forms style native `<form>`, `<fieldset>`, `<legend>`, `<label>`, inputs, selects, textareas, help text, and `:user-invalid` / `[aria-invalid="true"]` validation states cleanly with theme-adaptive `mask-image` icons (no auto-pencil icon on plain text inputs).
- [ ] Native interactive primitives (`<details>`/`<summary>`, `<dialog>`, `[popover]`, `<progress>`, `<meter>`) consume Core semantic intent context variables and rely on native Top Layer stacking with minimal `z-index` usage.
- [ ] All interactive controls expose unified `:focus-visible` rings (never on mouse click) and respect `prefers-reduced-motion` and `forced-colors`.
- [ ] All rules are wrapped in `@layer base`, use `--_*` private tokens where internal variables are needed (no global `@property`), pass stylesheet contract tests, and keep `npm run check` green.

## Comments

- **Core Foundation tokens available from Ticket 03 (`src/core/theme.css`, `src/core/intents.css`, `src/core/a11y.css`):** Consume these rather than introducing duplicates:
  - Semantic intent context & derived override hooks: `--background-color`, `--foreground-color`, `--background-color-hover`, `--background-color-muted` (leave derived override tokens unset on `:root` and evaluate via point-of-use `color-mix(in oklch, ...)`).
  - Motion & focus baselines: `--transition-duration` (already gated to `0ms` under `prefers-reduced-motion: reduce`), `--focus-ring`, `--focus-ring-offset`.
  - Surface & border: `--border-color`, `--background`, `--background-content`, `--background-content-muted`, `--surface`, `--surface-content`, `--disabled`, `--disabled-content`.
  - Scales: `--space-none`..`--space-2xl`, `--text-xs`..`--text-2xl`, `--radius-none`..`--radius-2xl` (and `--radius`).
  - Note: solid intent classes (`.primary`..`.disabled`) only set context variables; base elements/components (starting with `button` in this ticket) are the first solid consumers.
