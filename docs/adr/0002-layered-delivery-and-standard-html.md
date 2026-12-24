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
- Core vs. Components follows a sharpened domain boundary: standard HTML5 semantic elements, single-element semantic/ARIA form and action primitives (`input[type="checkbox"][role="switch"]`, `a[role="button"]`, `[role="group"]`, indeterminate `<progress>`), classless top-level landmark framing, theme tokens, and curated utilities live in Core; multi-part reusable UI patterns and stateful ARIA controls (Card, Alert, Badge, Drawer, Tabs) live in Components.
- Core frames top-level landmarks (`body > header`, `body > main`, `body > footer`) with a configurable `--page-width` token so drop-in semantic HTML5 pages render cleanly without wrapper classes, while `@layer layout` overrides framing effortlessly via cascade precedence.
- The redundant `.navbar` Component is retired in favor of contextual semantic `<nav>` styling in Core (horizontal inside `<header>`, stacked vertically inside `<footer>`, `<aside>`, and default contexts).
- `docs/` reads Component CSS directly from `src/components/` so the bundled stylesheet and copy-paste snippets share a single source of truth.
