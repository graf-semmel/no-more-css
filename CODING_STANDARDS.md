# Coding Standards (`no-more-css`)

Judgement-call conventions enforced during `/code-review`. Formatting (`.prettierrc.json`) and TypeScript strictness (`tsconfig.json`) are checked automatically by `npm run check`.

## TypeScript & Scripts

- **Naming**: Use `PascalCase` for components, interfaces, and type aliases; `camelCase` for variables, functions, and methods; `ALL_CAPS` for module constants.
- **Function style**: Use `function` declarations for named functions and methods; use arrow functions for inline callbacks and event handlers.

## Domain & CSS Craft

- **Canonical vocabulary**: Use the terms defined in [`GLOSSARY.md`](GLOSSARY.md) (`Core`, `Component`, `Layout`, `Teaching layer`, `Semantic intent`, `Surface modifier`, `Derived override token`) consistently across code, tests, and docs.
- **Source-as-textbook CSS**: Keep native CSS source files concise, readable, and commented where modern CSS decisions are non-obvious.
- **Variable isolation**: Set typography properties directly on base elements (`h1`–`h6`) and prefix **Component**-internal non-cascading custom properties with `--_*`.
- **Architecture alignment**: Follow [`DESIGN_SYSTEM_README.md`](DESIGN_SYSTEM_README.md) for cascade layers, theming tokens, the capped 7-step T-shirt scale, selectors, and Baseline 2024+ native interactivity.
