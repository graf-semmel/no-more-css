# 01: Sync domain glossary, ADRs, architecture catalog, and agent verification guardrails

**What to build:** Bring the repository's shared domain language, architectural decisions, per-layer catalog, design system documentation, package metadata, and agent instructions into alignment with the settled Core v1 polish and verification spec so every downstream ticket and contributor operates from a single accurate source of truth.

**Blocked by:** None (can start immediately)

**Status:** done

- [x] Domain glossary defines **Core** as including standard HTML5 semantic elements, single-element semantic/ARIA form and action primitives, classless top-level page framing, theme tokens, and curated utilities, while reserving **Component** for multi-part reusable UI patterns or stateful ARIA controls.
- [x] ADR-0002 is amended to document the sharpened **Core** vs. **Component** boundary, classless top-level landmark framing, and retiring the navbar **Component** in favor of contextual semantic navigation.
- [x] ADR-0003 is amended to document the decoupled link token and its unset hover **Derived override token**.
- [x] Per-layer catalog, design system architecture documentation, and package description match the actual post-refactor repository layout and settled **Core** scope with no stale Sass or deleted-file references.
- [x] Agent instructions document the two-tier verification workflow (zero-LLM-token rendered browser checks plus on-demand `@playwright/cli` targeted section screenshots with payload/token-size awareness) without creating a redundant ADR for easily reversible test tooling.
- [x] Repository check suite remains green.

## Comments

- Merged `feat/core-v1-01-sync-domain-docs` (`7fb64e6`) into `feat/core-v1-polish-and-verification`.
