# 04: Core Semantic intent contrast matrix and consumer breakout invariants

**What to build:** Add rendered browser invariants (on the unified `node --test` virtual-origin harness) that exhaustively verify all 8 **Core** **Semantic intents** across solid, `.outline`, and `.muted` **Surface modifiers** in light, dark, and nested inverted `[data-theme]` subtrees—including resting and `:hover` WCAG AA contrast from **Derived override tokens**—and prove ADR-0002's consumer breakout and optional colors bundle composition guarantees, fixing any real **Core** CSS defects uncovered in-pass.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] Keeping the static **Core** kitchen-sink fixture compact, a rendered browser test programmatically mounts all 8 **Semantic intents** × `{solid, .outline, .muted}` across light mode, dark mode, and nested inverted `[data-theme]` subtrees and asserts zero resting `axe-core` violations.
- [ ] For every non-disabled **Semantic intent** × **Surface modifier** combination across light and dark themes, rendered browser checks assert both a visible hover color shift and a programmatic WCAG 2.1 contrast ratio ≥ 4.5:1 on both resting and `:hover` states (using resolved rendered RGB values).
- [ ] Rendered browser tests verify ADR-0002 breakout guarantees: unlayered consumer CSS overrides `@layer` base, theme, and utility rules cleanly without `!important`.
- [ ] Rendered browser tests verify that loading the optional colors bundle alongside **Core** resolves palette tokens cleanly without breaking cascade layer priority.
- [ ] Any real **Core** CSS contrast, hover derivation, or cascade bug exposed by these invariants is fixed directly in **Core** CSS rather than relaxing assertions, and `npm run check` passes cleanly inside the sandbox.
