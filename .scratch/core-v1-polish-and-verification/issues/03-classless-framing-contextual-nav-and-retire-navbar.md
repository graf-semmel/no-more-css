# 03: Classless page framing, contextual `<nav>`, scoped `<aside>`, and retiring `.navbar`

**What to build:** Make a plain semantic HTML5 document using only **Core** frame itself cleanly on mobile and wide desktop viewports with zero wrapper classes, style navigation contextually across headers, footers, and sidebars without a separate navbar **Component**, scope bare `<aside>` callouts to content contexts, and update the documentation site to consume the new semantic navigation cleanly.

**Blocked by:** 02 (Standalone Core kitchen-sink fixture and Playwright + `axe-core` verification seam)

**Status:** done

- [x] Top-level header, main, and footer landmarks automatically center and constrain width via a configurable page-width token (without adding container or prose utility classes), while allowing Layer 3 **Layouts** to override page width cleanly via cascade layer precedence.
- [x] Paragraphs, lists, blockquotes, tables, and headings share a coherent reading column inside top-level main without an asymmetric paragraph-only width cap.
- [x] Contextual `<nav>` styling in **Core** renders header navigation horizontally with clean wrapping, link hit targets, hover tint, and active-page indicator, while stacking navigation links vertically inside footers, asides, and default contexts.
- [x] Bare `<aside>` callout styling is scoped to content contexts inside main and article elements, leaving top-level page sidebars unstyled for **Layouts**.
- [x] The redundant navbar **Component** is removed from the **Components** bundle and component documentation, and the documentation site header and footer use semantic `<header><nav>` and footer `<nav>` cleanly with no double padding or double borders.
- [x] Rendered Playwright + `axe-core` tests verify durable layout invariants (zero horizontal overflow at mobile and desktop, centered desktop framing, horizontal header nav vs. vertical footer/aside nav, scoped content aside, and zero WCAG AA violations) without adding one-time tombstone assertions for the removed navbar class.
- [x] Repository check suite passes green.

## Comments

- `0b09fe6` feat(core): add classless landmark framing, contextual nav, scoped aside, and retire .navbar (merged in `feat/core-v1-polish-and-verification`).
