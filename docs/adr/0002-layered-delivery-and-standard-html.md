---
status: accepted
---

# Three horizontal layers plus a vertical teaching layer, using standard HTML

`no-more-css` is structured as three horizontal layers—an imported Core stylesheet, an imported-and-copyable Components layer (single v1 bundle plus copy-pasteable `@layer components` recipes), and a copy-paste-only Layouts catalog (`@layer layout`)—crossed by a vertical Teaching layer where readable native CSS, annotated docs, and breakout guides teach modern Baseline 2024+ CSS. Hyphen-less custom HTML tags (`<row>`, `<column>`, `<card>`, `<badge>`) are dropped in favor of standard classes (`.row`, `.column`, `.card`, `.badge`) on semantic HTML elements.

## Considered Options

- **Monolithic single stylesheet containing Core, Components, and page Layouts**: Forces opinionated page shells and widgets onto every user and encourages bare-tag overrides (`aside`, `header`) that developers must fight.
- **Keep hyphen-less custom HTML tags (`<row>`, `<column>`) as dual selectors**: Slightly shorter markup, but invalid per the HTML Living Standard (`HTMLUnknownElement`, missing hyphen), breaks TypeScript JSX without augmentation, encourages replacing semantic landmarks with non-standard wrappers, and undermines the Teaching layer's credibility.
- **Copy-paste-only Components (no `components.css` bundle)**: Minimizes package surface, but adds friction for developers adopting several common widgets at once in v1.

## Consequences

- Every copy-paste Component and Layout recipe must open with the idempotent layer order header (`@layer reset, theme, base, layout, components, utilities;`) so pasting before Core loads never inverts cascade priority.
- Core vs. Components follows a clear domain boundary: standard HTML5 semantic elements and native browser primitives live in Core; reusable UI design patterns and ARIA widgets live in Components.
- `docs/` reads Component CSS directly from `src/components/` so the bundled stylesheet and copy-paste snippets share a single source of truth.
