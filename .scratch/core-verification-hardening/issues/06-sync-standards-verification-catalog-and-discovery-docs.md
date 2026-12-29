# 06: Sync coding standards, verification guide, catalog, and discovery docs

**What to build:** Bring all repository context pointers, coding standards, architecture catalog entries, verification documentation, and product discovery notes fully up to date with the shipped **Core** verification tooling and settled **Core** architecture so future AI agents and human contributors receive accurate, contradiction-free guidance.

**Blocked by:** 01: Sandbox-safe, state-aware section inspector with ARIA snapshots, 02: Perceptual pixel-diff visual review gallery and footer landmark, 03: Core full-document axe-core, focus-visible, forced-colors, and RTL invariants, 04: Core Semantic intent contrast matrix and consumer breakout invariants, 05: Baseline 2024 CSS linting and Core bundle-size guardrails

**Status:** done

- [x] The coding standards document accurately explains the lean tooling boundary: `oxlint` + `oxfmt` for JS/TS/Astro/formatting, CSS-only `@eslint/css` for Baseline 2024 and CSS validity enforcement, and LightningCSS AST contracts for bundled framework invariants.
- [x] The verification guide accurately documents the updated three-tier workflow: `lint:css`, bundle-size reporting and **Core** gzip budget, the expanded **Core** rendered and `axe-core` invariants, the sandbox-safe direct-Playwright `inspect:section` interface (`--snapshot`, `--hover`, `--focus`, `--open`, `--forced-colors`, `--dir`, `.inspect/` output directory), and `review`'s perceptual pixel-diff gallery and stdout changed-path output.
- [x] The architecture catalog removes stale references to the external Playwright CLI wrapper and reflects the current **Core** verification seam accurately.
- [x] The product discovery roadmap section removes superseded legacy wording (such as `65ch` prose caps, decorative `mask-image` form icons, and legacy Layer 2 `Switch`/`Navbar` placement) so it aligns cleanly with the settled **Core** architecture and catalog.
- [x] Root agent context pointers remain concise and accurate, canonical `GLOSSARY.md` vocabulary is used throughout with zero glossary/ADR churn, and `npm run check` passes cleanly.

## Comments

- Implemented and merged on `feat/core-verification-hardening` in `444c787`.
