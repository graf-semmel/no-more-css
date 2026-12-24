# CSS Framework

Shared domain vocabulary for the `no-more-css` stylesheet architecture.

## Layers

**Core**:
The imported base stylesheet covering standard HTML5 semantic elements, single-element semantic/ARIA form and action primitives (`input[type="checkbox"][role="switch"]`, `a[role="button"]`, `[role="group"]`, indeterminate `<progress>`), classless top-level page framing, theme tokens, and curated utilities.
_Avoid_: classless base, reset-only

**Component**:
A multi-part reusable UI pattern or stateful ARIA control not provided natively by HTML (such as Card, Alert, Badge, Drawer, or Tabs), shipped in the components bundle and as a copy-paste recipe.
_Avoid_: widget, pattern

**Layout**:
A copy-paste page structure built from semantic HTML landmarks and modern CSS, never distributed as an imported stylesheet.
_Avoid_: template, shell, page component

**Teaching layer**:
The vertical discipline across Core, Components, and Layouts that uses idiomatic source CSS, annotated documentation, and breakout guides to teach modern CSS.
_Avoid_: tutorial layer, docs-only

## Theming

**Semantic intent**:
A universal status or emphasis role (such as primary, secondary, success, danger, warning, info, surface, or disabled) that sets local context colors consumed by any element or component.
_Avoid_: color variant, component color class

**Surface modifier**:
A modifier (such as outline or muted) that changes how an element or component renders its active semantic intent.
_Avoid_: style variant

**Derived override token**:
An optional, unset state token evaluated at point of use that falls back to automatic color derivation unless explicitly overridden by the developer.
_Avoid_: computed token, default state token
