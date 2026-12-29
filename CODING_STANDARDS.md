# Coding Standards (`no-more-css`)

Judgement-call conventions enforced during `/code-review`. Automated checks in `npm run check` enforce formatting (`oxfmt` via `npm run format:check` / `.oxfmtrc.json`, including Astro templates), TypeScript strictness (`tsconfig.json`, `docs/tsconfig.json`), JS/TS/Astro linting (`oxlint` via `npm run lint:js` / `.oxlintrc.json`, including `func-style: "declaration"`), Baseline 2024 CSS linting (`@eslint/css` via `npm run lint:css` / `eslint.config.mjs`), shell script checks (`npm run lint:scripts`), and LightningCSS stylesheet contracts.

## TypeScript & Scripts

- **Naming**: Use `PascalCase` for components, interfaces, and type aliases; `camelCase` for variables, functions, and methods; `ALL_CAPS` for module constants.
- **Proportionality**: Reach for the smallest native tool (a short shell script, direct assertions, or existing contract checks) and introduce a helper abstraction only when multiple real call sites need it.
- **Lean tooling**: Keep a strict three-way boundary:
  - Use Oxc tools (`oxlint` + `oxfmt` with `@astrojs/compiler-rs`) for JS/TS/Astro linting and repository formatting (TypeScript, JavaScript, CSS, JSON, Markdown, and Astro templates) instead of JS ESLint plugins or Prettier.
  - Use CSS-only `@eslint/css` (`eslint.config.mjs`, scoped strictly to `src/**/*.css` and `docs/**/*.css`) for Baseline 2024 availability (`css/use-baseline`) and CSS validity (`css/no-invalid-properties`, `css/no-unmatchable-selectors`).
  - Use LightningCSS AST contracts (`src/stylesheet-contract.ts`) instead of Stylelint for bundled framework invariants (layer order, zero unlayered rules, zero `!important`, zero `@property`, duplicate declarations, and zero JS runtime).
- **CLI flags**: Parse script arguments with Node's built-in `node:util` `parseArgs` (`strict: true`) rather than hand-rolled `startsWith` loops.

## Domain & CSS Craft

- **Canonical vocabulary**: Use the terms defined in [`GLOSSARY.md`](GLOSSARY.md) (`Core`, `Component`, `Layout`, `Teaching layer`, `Semantic intent`, `Surface modifier`, `Derived override token`) consistently across code, tests, and docs.
- **Source-as-textbook CSS**: Keep native CSS source files concise, readable, and commented where modern CSS decisions are non-obvious.
- **Variable isolation**: Set typography properties directly on base elements (`h1`–`h6`) and prefix **Component**-internal non-cascading custom properties with `--_*`.
- **Architecture alignment**: Follow [`DESIGN_SYSTEM_README.md`](DESIGN_SYSTEM_README.md) for cascade layers, theming tokens, the capped 7-step T-shirt scale, selectors, and Baseline 2024+ native interactivity.
- **Invariant-first tests**: Assert durable behavioral and architectural invariants; omit deletion tombstones and exact aesthetic locks (pixel widths, hardcoded rem/OKLCH values, exact utility counts).
