# Coding Standards (`no-more-css`)

Judgement-call conventions enforced during `/code-review`. Formatting (`oxfmt` via `npm run format:check` / `.oxfmtrc.json`, including Astro templates), TypeScript strictness (`tsconfig.json`, `docs/tsconfig.json`), JS/TS/Astro linting (`oxlint` via `npm run lint:js` / `.oxlintrc.json`, including `func-style: "declaration"`), shell script checks (`npm run lint:scripts`), and LightningCSS stylesheet contracts are checked automatically by `npm run check`.

## TypeScript & Scripts

- **Naming**: Use `PascalCase` for components, interfaces, and type aliases; `camelCase` for variables, functions, and methods; `ALL_CAPS` for module constants.
- **Proportionality**: Reach for the smallest native tool (a short shell script, direct assertions, or existing contract checks) and introduce a helper abstraction only when multiple real call sites need it.
- **Lean tooling**: Keep LightningCSS AST contracts instead of Stylelint (single CSS parser matching the build pipeline, zero PostCSS ecosystem bloat) and Oxc tools (`oxlint` + `oxfmt` with `@astrojs/compiler-rs`) instead of ESLint and Prettier (fast Rust-native linting and formatting covering TypeScript, JavaScript, CSS, JSON, Markdown, and Astro templates with minimal dependencies).
- **Shell scripts**: `npm run lint:scripts` runs `bash -n scripts/*.sh` and runs `shellcheck scripts/*.sh` whenever `shellcheck` is on `PATH`; Linux CI (`.github/workflows/check.yml`) enforces `shellcheck scripts/*.sh` as a blocking step.
- **CLI flags**: Parse script arguments with Node's built-in `node:util` `parseArgs` (`strict: true`) rather than hand-rolled `startsWith` loops.

## Domain & CSS Craft

- **Canonical vocabulary**: Use the terms defined in [`GLOSSARY.md`](GLOSSARY.md) (`Core`, `Component`, `Layout`, `Teaching layer`, `Semantic intent`, `Surface modifier`, `Derived override token`) consistently across code, tests, and docs.
- **Source-as-textbook CSS**: Keep native CSS source files concise, readable, and commented where modern CSS decisions are non-obvious.
- **Stylesheet contracts**: The CSS build pipeline and contract analyzer fail on any LightningCSS warning, traverse `nested-declarations` nodes (including `@starting-style`, nested `@media`, and post-nesting blocks), enforce vendor-prefix-aware duplicate-declaration checks on source modules, and check non-recipe documentation stylesheets for AST hygiene (`!important`, global `@property`, hyphen-less custom HTML tags, duplicates, warnings) while still allowing unlayered consumer overrides.
- **Variable isolation**: Set typography properties directly on base elements (`h1`–`h6`) and prefix **Component**-internal non-cascading custom properties with `--_*`.
- **Architecture alignment**: Follow [`DESIGN_SYSTEM_README.md`](DESIGN_SYSTEM_README.md) for cascade layers, theming tokens, the capped 7-step T-shirt scale, selectors, and Baseline 2024+ native interactivity.
- **Invariant-first tests**: Assert durable behavioral and architectural invariants; omit deletion tombstones and exact aesthetic locks (pixel widths, hardcoded rem/OKLCH values, exact utility counts).
