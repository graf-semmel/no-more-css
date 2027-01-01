# Repository Context (`no-more-css`)

**No More CSS** (`no-more-css`) is a zero-JS, semantic-first CSS framework ("90% semantic HTML5/ARIA, 10% curated utilities") structured as a **3+1 layered architecture** (**Core**, **Components**, **Layouts**, crossed by the **Teaching layer**) built on **100% native Baseline 2024+ CSS** and bundled via LightningCSS (zero Sass).

## Context Pointers

- **Domain Vocabulary**: Read [`GLOSSARY.md`](GLOSSARY.md) for canonical terms (`Core`, `Component`, `Layout`, `Teaching layer`, `Semantic intent`, `Surface modifier`, `Derived override token`).
- **Per-Layer Catalogs**: Read [`CATALOG.md`](CATALOG.md) for the authoritative inventory across all four layers.
- **Design System Architecture**: Read [`DESIGN_SYSTEM_README.md`](DESIGN_SYSTEM_README.md) when adding or changing `src/` CSS layers, tokens, **Derived override tokens**, T-shirt scales, selectors, or native interactivity.
- **Coding Standards**: Read [`CODING_STANDARDS.md`](CODING_STANDARDS.md) during code review or when matching repo conventions.
- **Product Discovery & v1 Scope**: Read [`DISCOVERY.md`](DISCOVERY.md) when evaluating feature scope or tracking v1 alignment.
- **Vision & Philosophy**: Read [`README.md`](README.md) when writing documentation copy.
- **ADRs**: Read [`docs/adr/0002-layered-delivery-and-standard-html.md`](docs/adr/0002-layered-delivery-and-standard-html.md), [`0003`](docs/adr/0003-undefined-override-hooks-and-color-mix-theming.md), and [`0004`](docs/adr/0004-baseline-2024-native-interactivity.md) when changing architecture, theming, or interactivity.
- **Documentation Site (`docs/`)**: Read [`docs/README.md`](docs/README.md) when editing Astro pages, layouts, or live previews.
- **Rendered & Visual Verification**: Read [`docs/agents/verification.md`](docs/agents/verification.md) when editing Core CSS, writing Playwright/`axe-core` rendered tests, or running visual checks (`npm run visual:inspect`, `npm run visual:diff`, `npm run visual:serve`).

---

## Feedback loops

Run `npm run check` to verify the repository.

- **Worktree:** Create git worktrees under `.worktrees/<branch-slug>` via `npm run worktree -- <branch> [base-ref]` (clones lockfile-verified root + `docs/` `node_modules`); clean up obsolete worktrees with `npm run worktree:clean` (supports `--base <ref>` and target branches); never commit directly on `main`.
- **Gate:** Run `npm run check` before every commit, PR, push, or review reply.
- **Integrity:** Keep every test and check intact; if a check looks wrong, stop and explain why.

---

## Agent skills

### Issue tracker

Local markdown files under `.scratch/<feature-slug>/issues/<NN>-<slug>.md`. See [`docs/agents/issue-tracker.md`](docs/agents/issue-tracker.md).

### Triage labels

Default five-role triage label vocabulary (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`). See [`docs/agents/triage-labels.md`](docs/agents/triage-labels.md).

### Domain docs

Single-context layout (`GLOSSARY.md` and `docs/adr/` at the repo root). See [`docs/agents/domain.md`](docs/agents/domain.md).
