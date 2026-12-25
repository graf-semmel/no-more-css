# 04: SSH review HTTP server (`review:serve`) & three-tier verification docs

**What to build:** Add a zero-dependency `npm run review:serve` HTTP server bound to `127.0.0.1:4173` by default (configurable via `--host` and `--port`) so maintainers working over SSH can port-forward and browse both the `.review/` Before-and-After screenshot gallery and the live current kitchen sink in their browser. Complete the three-tier verification documentation and root agent verification pointer so agents run `review` automatically before handing off visual pull requests.

**Blocked by:** 02 (Free Linux cross-browser CI workflow), 03 (Local Before/After visual review capture)

**Status:** done

- [x] `npm run review:serve` serves the `.review/` gallery at `/` (falling back to a clean page linking directly to the live kitchen sink when `.review/` has not been generated yet), serves fixture HTML and compiled stylesheets from the repository root with proper MIME types, rejects path-traversal attempts with `403`, and returns `404` for missing files
- [x] Server defaults to `127.0.0.1` and port `4173`, supports `--host` and `--port` overrides, prints clickable URLs for both `/` and the live kitchen sink, and adds zero new npm dependencies
- [x] Adds socket-free HTTP request-handler unit tests under the Node test runner covering `/` (with and without `.review/`), live fixture HTML, compiled CSS, `404`, and `403` path-traversal rejection
- [x] Updates the verification guide to a three-tier model (1: automated zero-token checks including cross-browser CI, 2: on-demand `inspect:section` agent visual checks, 3: `review` and `review:serve` human visual review with the agent pre-handoff `review` habit) and updates the single verification pointer line in root agent instructions
- [x] Keeps the CSS framework glossary strictly domain-focused with no tooling terms added, leaves all existing npm script names unchanged, and passes `npm run check`

## Comments

- Merged on `feat/verification-sandbox-ci-and-visual-review` at `3807220` (code review polish merged at `ad5b885`).
