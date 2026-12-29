# 05: Baseline 2024 CSS linting and Core bundle-size guardrails

**What to build:** Close the static **Core** compatibility and footprint blind spots by introducing CSS-only Baseline 2024 linting via `@eslint/css` wired into the repository check gate, reporting raw and gzipped bundle sizes from the CSS build CLI, and enforcing a generous gzip sanity ceiling on minified **Core** in the contract suite.

**Blocked by:** None (can start immediately)

**Status:** done

- [x] A minimal CSS-only ESLint configuration using `@eslint/css` lints repository CSS files with `css/use-baseline` enforced at Baseline `2024` (allowing `@supports`-guarded progressive enhancement), `css/no-invalid-properties`, and `css/no-unmatchable-selectors`, while leaving JS/TS/Astro linting exclusively on `oxlint` and bundled invariant checks on LightningCSS AST contracts.
- [x] A `lint:css` npm script runs cleanly on the repository's existing stylesheets and is wired into `npm run check` as a blocking gate.
- [x] A focused contract test passes synthetic CSS snippets through the CSS lint configuration to verify that a post-2024 or invalid CSS rule is rejected while an `@supports`-guarded block passes.
- [x] Running the CSS build script directly as a CLI prints a concise per-bundle raw and gzipped size summary computed via Node's built-in `zlib` module (without adding external size-budget packages).
- [x] The stylesheet/package contract suite enforces a generous `<= 10 KiB` gzip sanity ceiling on minified **Core**, and `npm run check` passes cleanly inside the sandbox.

## Comments

- Implemented and merged on `feat/core-verification-hardening` in `bae7b26` (review fixes in `48b3f24`).
