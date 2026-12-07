# Repository Context (`no-more-css`)

**No More CSS** (`no-more-css`) is a zero-JS, semantic-first CSS framework ("90% semantic HTML/ARIA + custom tags, 10% escape-hatch utilities") built on `@layer`, `oklch(from ...)` relative colors, `:has()`, and native CSS nesting.

## Context Pointers

- **Product Discovery, 80/20 Principles, Architectural Traps & v1 Checklist**: Read [`DISCOVERY.md`](DISCOVERY.md) when evaluating feature scope, refactoring components, or tracking v1 alignment tasks.
- **Vision, Philosophy & Strengths/Weaknesses**: Read [`README.md`](README.md) when planning features or writing documentation copy.
- **Design System Architecture**: Read [`DESIGN_SYSTEM_README.md`](DESIGN_SYSTEM_README.md) when adding or modifying CSS layers, color tokens, context variables, sizing/spacing scales, or component selectors.

---

## Core Architectural Rules (`src/`)

1. **Cascade Layers**: Wrap every rule in its designated layer (`@layer reset, theme, base, layout, components, utilities;`). Keep all stylesheets 100% native CSS and rely on layer precedence instead of `!important`.
2. **Universal Context-Variable Pattern**: Semantic intent classes (`.primary`, `.secondary`, `.success`, `.danger`, `.warning`, `.info`, `.surface`, `.disabled`) set `--background-color`, `--foreground-color`, and `--background-color-accent` (computed via `oklch(from ...)`). Components consume these context variables rather than defining component-specific color classes; `.outline` and `.muted` flip how components render them.
3. **Domain-Specific Scales**:
   - **Numeric (`--dim-0`..`--dim-16`)**: Use for spacing, gaps, padding, margin, and dimensions (`.gap-*`, `.p-*`, `.m-*`).
   - **T-Shirt (`xs`, `sm`, `md`, `lg`, `xl`...)**: Use strictly for harmonic typography (`--text-*`), border-radius (`--radius-*`), and composite component size modifiers (`.xs`, `.sm`, `.lg`, `.xl`).
4. **Dual-Selector Ergonomics**: Pair custom HTML tag selectors with class equivalents (`row, .row`, `column, .column`, `card, .card`, `badge, .badge`).
5. **Dual-Trigger Zero-JS Interactivity**: Support both `:has(input:checked)` and ARIA state attributes (`[aria-selected="true"]`, `[aria-expanded="true"]`). Keep hidden state inputs keyboard-focusable (`opacity: 0; position: absolute; width: 0; height: 0;`) and style parent focus rings via `:has(input:focus-visible)`.
6. **Theme-Adaptive Icons**: Render inline SVG data-URI icons via CSS `mask-image` with `background-color: currentColor` so they adapt automatically to light/dark themes.

---

## Documentation Site Quirks (`docs/`)

- **Astro Config (`docs/astro.config.mjs`)**: Aliases `@acss` to `../src`, uses build-time Shiki syntax highlighting, and minifies CSS with LightningCSS. `docs/src/layouts/Layout.astro` imports `@acss/all.scss`.
- **Stripping Astro Dev Attributes (`docs/src/components/Preview.astro`)**: In `astro dev` mode, Astro injects `data-astro-source-file`, `data-astro-source-loc`, and `data-astro-cid-*` onto slot HTML. `Preview.astro` strips those attributes before running `js-beautify` and Shiki `<Code />`.
- **Zero-Bundle Live Shiki Updates (`docs/src/pages/layout.astro`)**: The Flexbox playgrounds pre-render CSS code blocks at build time via Astro's Shiki `<Code />` component and mutate only the value `<span>` text nodes in vanilla `<script>` on `input` events.

---

## Coding Conventions (`.github/instructions/general.instructions.md`)

- **Components, Interfaces, Type Aliases**: `PascalCase`
- **Variables, Functions, Methods**: `camelCase`
- **Constants**: `ALL_CAPS`
- **Function Declarations**: Use `function` declarations for named functions and methods; use arrow functions for inline callbacks and event handlers.
- **Formatting**: Prettier (`.prettierrc.json`: `tabWidth: 2`, `semi: true`, `singleQuote: false`).

---

## Feedback loops

Run `npm run check` to verify the repository (runs root TypeScript `typecheck`, `docs` + `src/all.scss` build, Prettier `format:check`, and `node --test` unit tests across `src/` and `factory/`).

- **Rule:** Always commit on a dedicated branch in a separate git worktree, never directly on `main`.
- **Rule:** Run `npm run check` before every commit. Do not open a PR, push a fix, or reply on a review thread while `npm run check` is red.
- **Rule:** Never delete, skip, or weaken a test or check to make it pass. If a check looks wrong, stop and explain why.

---

## Agent skills

### Issue tracker

Local markdown files under `.scratch/<feature-slug>/issues/<NN>-<slug>.md`. See `docs/agents/issue-tracker.md`.

### Triage labels

Default five-role triage label vocabulary (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`). See `docs/agents/triage-labels.md`.

### Domain docs

Single-context layout (`GLOSSARY.md` and `docs/adr/` at the repo root). See `docs/agents/domain.md`.
