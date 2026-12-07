# Repository Context (`no-more-css`)

**No More CSS** (`no-more-css`) is a zero-JS, semantic-first CSS framework ("90% semantic HTML5/ARIA, 10% curated utilities") structured as a **3+1 layered architecture** (**Core**, **Components**, **Layouts**, crossed by the **Teaching layer**) built on **100% native Baseline 2024+ CSS** (`@layer`, `color-mix(in oklch, ...)`, `light-dark()`, `:has()`, `[popover]`, `<dialog>`, Container Queries, native CSS nesting) and bundled via LightningCSS (zero Sass).

## Context Pointers

- **Domain Vocabulary**: Read [`GLOSSARY.md`](GLOSSARY.md) for canonical terms (`Core`, `Component`, `Layout`, `Teaching layer`, `Semantic intent`, `Surface modifier`, `Derived override token`).
- **Per-Layer Catalogs**: Read [`CATALOG.md`](CATALOG.md) for the authoritative inventory and migration status (`keep`, `refactor`, `move`, `new`, `delete`) across all four layers.
- **Product Discovery & v1 Scope**: Read [`DISCOVERY.md`](DISCOVERY.md) when evaluating feature scope or tracking v1 alignment.
- **Vision & Philosophy**: Read [`README.md`](README.md) when writing documentation copy.
- **Design System Architecture**: Read [`DESIGN_SYSTEM_README.md`](DESIGN_SYSTEM_README.md) when adding or modifying CSS layers, tokens, **Derived override tokens**, T-shirt scales, or selectors.
- **ADRs**: Read [`docs/adr/0002-layered-delivery-and-standard-html.md`](docs/adr/0002-layered-delivery-and-standard-html.md), [`0003`](docs/adr/0003-undefined-override-hooks-and-color-mix-theming.md), and [`0004`](docs/adr/0004-baseline-2024-native-interactivity.md).

---

## Core Architectural Rules (`src/`)

1. **Cascade Layers & Native CSS**: Wrap every rule in its designated layer (`@layer reset, theme, base, layout, components, utilities;`). Keep all stylesheets 100% native Baseline 2024+ CSS (zero Sass, zero `!important`). Every copy-paste **Component** and **Layout** recipe must open with the idempotent layer order header.
2. **Standard HTML5 & Class Selectors Only**: Use standard classes (`.row`, `.column`, `.card`, `.badge`) on valid HTML5 elements. Never use hyphen-less custom HTML tags (`<row>`, `<column>`, `<card>`, `<badge>`).
3. **Theming, Semantic Intents & Derived Override Tokens**:
   - **Core** uses minimal public semantic tokens with `light-dark()` and `:root { color-scheme: light dark; }`, plus `[data-theme="light" | "dark"]` on root or nested subtrees, and explicit `--*-content` contrast pairs. The 18-hue palette belongs in the optional `no-more-css/colors` entry point, not **Core**.
   - **Semantic intent** classes (`.primary`, `.secondary`, `.success`, `.danger`, `.warning`, `.info`, `.surface`, `.disabled`) set `--background-color` and `--foreground-color`; **Surface modifiers** (`.outline`, `.muted`) flip how elements and **Components** render them.
   - **Derived override tokens** (e.g., hover/muted overrides) are left unset on `:root` and evaluated at point of use via `color-mix(in oklch, ...)` toward the contrasting pole.
4. **Unified Capped 7-Step T-Shirt Scale**: Standardize on `none`, `xs`, `sm`, `md`, `lg`, `xl`, `2xl` across spacing (all-sides `.gap-*`, `.p-*`, `.m-*` from `0` to `3rem`), typography (`--text-*`), border radius (`--radius-*`), and **Component** density (`.xs`..`.xl`). Do not add numeric `--dim-*` spacing classes, directional spacing utilities (`.px-*`/`.py-*`), or fixed `.grid-cols-*` track classes.
5. **Variable Isolation**: Apply CSS properties directly on base elements (`h1`–`h6`) and prefix **Component**-internal non-cascading variables with `--_*`. Never register generic sizing names with global `@property`.
6. **Baseline 2024+ Native Interactivity & Accessibility**: Use `[popover]`, `<dialog>`, and `<details name="...">` for overlays/drawers/accordions and standard ARIA attributes (`[role="tablist"]`, `[role="tab"][aria-selected="true"]`, `[role="tabpanel"]`) for Tabs—never hidden checkbox drawers or radio-inside-tab `:has(:checked)` hacks. Include unified `:focus-visible` rings, `prefers-reduced-motion`, `forced-colors`, and `:user-invalid` / `[aria-invalid="true"]` form validation.
7. **Theme-Adaptive Icons**: Render inline SVG data-URI icons via CSS `mask-image` with `background-color: currentColor` (never auto-icons on plain `input[type="text"]`).

---

## Documentation Site Quirks (`docs/`)

- **Astro Config (`docs/astro.config.mjs`)**: Aliases `@acss` to `../src`, uses build-time Shiki syntax highlighting, and minifies CSS with LightningCSS. (`docs/src/layouts/Layout.astro` currently imports `@acss/all.scss` and is migrating to native **Core** + **Components** entry points.)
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

Run `npm run check` to verify the repository (runs root TypeScript `typecheck`, `docs` build, Prettier `format:check`, and `node --test` unit tests across `src/` and `factory/`).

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
