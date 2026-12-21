---
status: deprecated
---

# Keep orchestrator brakes deterministic in thin TypeScript, using `gh` for GitHub

> **Deprecated:** The repo-embedded v0 software factory (`factory/`) was removed from `no-more-css`. Planned specs and tickets are now implemented directly using native Antigravity capabilities and global agent skills rather than maintaining a custom local orchestrator inside this repository.

The software factory orchestrator (`factory/`) stays in thin, zero-dependency TypeScript with deterministic ticket selection and zero-token isolation for headless `agy` runs, while delegating GitHub operations to the `gh` CLI (scoped via `GH_TOKEN`) and letting the model draft PR descriptions into a gitignored worktree file (`factory/.logs/pr-body.md`).

## Considered Options

- **Give the model the repo-scoped PAT to push and open PRs**: Eliminates most git/PR orchestration code, but lets a confused or prompt-injected headless run push broken branches, open duplicate PRs, or edit other ticket files even with branch protection on `main`.
- **Hand-rolled GitHub REST/GraphQL client in TypeScript**: Avoids depending on `gh`, but duplicates HTTP/GraphQL boilerplate across PR creation, PR listing, and review-thread replies.
- **Pure shell script (`bash`/`zsh`)**: Shorter on paper, but fragile on JSON/markdown/quoting edge cases and harder to cover with fast `node --test` unit tests.
- **Model-driven ticket selection**: Burns model quota and latency on every idle poll and risks misreading `Blocked by:` or `Status: draft`.

## Consequences

- Headless `agy` runs never receive `GITHUB_TOKEN`, `GH_TOKEN`, or `FACTORY_GITHUB_TOKEN`; the orchestrator remains the sole gatekeeper for `npm run check`, the ticket-diff guard, `Status: done`, `git push`, and `gh pr create`.
- The model still owns all coding and PR write-up quality by writing `factory/.logs/pr-body.md` inside its sandboxed worktree, with a short orchestrator fallback template if the file is absent.
- `gh` is an explicit runtime prerequisite on the runner alongside `git`, `node`, and `agy`.
