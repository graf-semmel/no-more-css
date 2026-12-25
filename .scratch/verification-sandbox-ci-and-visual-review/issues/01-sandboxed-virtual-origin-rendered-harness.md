# 01: Sandboxed virtual-origin rendered test harness

**What to build:** Serve fixtures and compiled stylesheets to the rendered Playwright test suite through virtual-origin request interception (`http://fixture.local/`) reading directly from disk instead of binding a loopback HTTP port, so the full repository check passes inside sandboxed environments with zero loopback prompts while preserving real HTTP origin semantics across Chromium, Firefox, and WebKit. Export the shared virtual-origin routing helper, canonical viewport sizes, and theme modes for reuse by visual review capture, while keeping the loopback fixture server isolated for the single-section CLI inspection helper.

**Blocked by:** None (can start immediately)

**Status:** done

- [x] Rendered Playwright suite serves fixture HTML and compiled stylesheets (including both **Core** and **Components** bundles) via `http://fixture.local/` request interception directly from disk without binding a loopback port
- [x] Requests outside `http://fixture.local/` are aborted so unintended external network calls fail tests loudly
- [x] Virtual-origin routing enforces path containment and serves appropriate MIME types for HTML, CSS, SVG, JS, and JSON assets
- [x] The virtual-origin routing seam, canonical viewport definitions (`375×812` mobile, `1280×800` desktop), and theme modes (`light`, `dark`) are exported for reuse by downstream review tooling
- [x] Single-section CLI visual inspection retains its loopback fixture server and continues to function unchanged
- [x] The full repository check (`npm run check`) passes strictly inside the sandbox with zero loopback errors across all existing tests, and `PLAYWRIGHT_BROWSERS=chromium,webkit` rendered tests remain green

## Comments

- Merged on `feat/verification-sandbox-ci-and-visual-review` at `ab64c31` (code review polish merged at `ad5b885`).
