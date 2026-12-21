# 01: Align vision docs and establish per-layer catalogs

**What to build:** Bring all repository documentation (vision, design system architecture, product discovery, and agent steering rules) into alignment with the 3+1 layered architecture (Core, Components, Layouts, Teaching layer) and ADRs 0002–0004, removing contradictions from the previous architecture (such as split numeric/T-shirt scales, Sass build references, hyphen-less custom HTML tags, and checkbox/radio hacks). Publish explicit per-layer catalogs covering Core, Components, Layouts, and the Teaching layer, tagging every item's current status (keep, refactor, move, new, or delete) so downstream implementation tickets have a single authoritative roadmap.

**Blocked by:** None (can start immediately)

**Status:** done
**Labels:** ready-for-agent
**Spec:** `.scratch/layered-architecture-v1/spec.md`

- [x] Repository vision, design system, discovery, and agent steering documentation all describe the 3+1 layered architecture using the canonical terms in the domain glossary (`Core`, `Component`, `Layout`, `Teaching layer`, `Semantic intent`, `Surface modifier`, `Derived override token`).
- [x] Contradictory legacy guidance (numeric `--dim-*` spacing scales, Sass build references, hyphen-less custom HTML tags, global `@property` for generic sizing names, checkbox drawers, and radio-inside-tab hacks) is removed or explicitly marked superseded.
- [x] Explicit catalogs exist for Core, Components, Layouts, and the Teaching layer, with every item tagged with its migration status against the existing codebase.
- [x] `npm run check` passes cleanly (including Prettier formatting check).

## Comments

- Completed in PR #19 (`8a9737f`).
