# No More CSS: Sandboxed Rendered Harness, Cross-Browser CI & Local Visual Review

Status: ready-for-agent
Labels: ready-for-agent

## Problem Statement

While **Core** now has deterministic Playwright and `axe-core` coverage, three practical friction points slow down both AI-assisted development and human verification:

- **Sandbox friction on every verification run**: The rendered test harness binds a local loopback HTTP server, which fails inside sandboxed agent environments. Every repository check run burns extra turns and interrupts the maintainer for a manual sandbox-bypass approval.
- **Unverified Firefox and WebKit parity in CI**: Continuous integration currently installs and runs Chromium only, while local macOS Playwright Firefox fails to launch due to a host profile bug. Baseline 2024+ CSS features (`color-mix()`, `light-dark()`, `:has()`, `@starting-style`, `<dialog>`, `[popover]`) therefore lack continuous automated verification in Firefox and WebKit.
- **Human visual verification bottleneck over SSH**: Because AI coding agents author most stylesheet changes, reviewing large CSS diffs line by line does not scale. The maintainer needs a fast, zero-manual-screenshot way to see Before-and-After rendered changes and interact with the live current kitchen-sink page—including over an SSH connection where local `file://` URLs are unreachable.

## Solution

Close the verification loop with three lean, zero-new-dependency improvements built on the existing toolchain:

1. **Sandboxed Virtual-Origin Rendered Harness**: Serve fixtures and compiled stylesheets to Playwright via virtual-origin request interception directly from disk instead of binding a loopback HTTP port. Repository checks run cleanly inside the sandbox with zero approval prompts while preserving real HTTP origin semantics across Chromium, Firefox, and WebKit.
2. **Free Linux Cross-Browser CI Guardrail**: Add a dedicated, path-filtered Linux CI workflow that runs the canonical cross-browser rendered suite across Chromium, Firefox, and WebKit on pull requests and pushes to `main` touching stylesheet sources, tests, or dependencies, plus manual dispatch.
3. **Minimal Local Visual Review & SSH Review Server**: Add two composable npm scripts—`review` to capture Before-and-After section screenshots into a gitignored `.review/` gallery (tucking byte-identical sections into a native disclosure element and linking to the live fixture) and `review:serve` to serve both the gallery and the live current kitchen sink over a zero-dependency HTTP server suitable for SSH port forwarding. Document this as Tier 3 (**Human Visual Review**) in the repository's verification guide so agents generate fresh review snapshots before handing off visual pull requests.

## User Stories

1. As an AI coding agent running the repository gate inside a sandboxed environment, I want rendered Playwright tests to load fixtures and compiled stylesheets without binding a loopback port, so that verification passes on the first attempt with zero sandbox-bypass prompts and zero wasted tokens.
2. As a maintainer reviewing agent runs, I want rendered tests to fail loudly if a fixture accidentally attempts an external network request, so that verification remains deterministic and offline-safe.
3. As a maintainer verifying **Core** and **Component** interactions, I want virtual-origin routing to support both the primary **Core** bundle and secondary bundles (such as the **Components** stylesheet), so that cross-layer surface-modifier tests continue working identically across browsers.
4. As a developer relying on Baseline 2024+ CSS guarantees, I want pull requests touching stylesheets or rendered tests to run the full rendered suite across Chromium, Firefox, and WebKit on Linux CI, so that browser-specific regressions are caught automatically before merge even when local Firefox is unavailable.
5. As a maintainer working on documentation-only pull requests, I want the cross-browser CI workflow to trigger only when stylesheet sources, tests, package manifests, or the workflow itself change (plus manual dispatch), so that non-CSS pull requests stay fast.
6. As a maintainer enforcing cross-browser quality, I want Firefox or WebKit failures in the cross-browser workflow to fail the pull-request check rather than being silently ignored, so that Baseline 2024+ parity remains a real guardrail.
7. As a maintainer managing repository security and CI runtime, I want the cross-browser workflow to use minimal read-only permissions, cancel superseded pull-request runs, skip unnecessary documentation builds, and follow Playwright's recommendation against caching browser binaries, so that CI stays secure, lean, and reliable.
8. As a human reviewer checking an AI-authored CSS pull request without reading hundreds of lines of stylesheet diffs, I want a single `review` command that builds the baseline CSS and captures Before-and-After screenshots for every section across Desktop and Mobile in Light and Dark themes, so that I can verify rendered visual changes in under a minute.
9. As a human reviewer working on a feature branch that is behind `main`, I want `review` to compare against the branch's merge-base with `main` by default (or `HEAD` when working directly on `main`), with a `--base` override, so that I only see changes introduced by my branch rather than unrelated commits on `main`.
10. As a human reviewer evaluating a pull request that adds new markup or sections to a fixture alongside CSS changes, I want both baseline CSS and current CSS rendered against the current branch's HTML fixture, so that sections align one-to-one and I immediately see how baseline styles versus branch styles render the new markup.
11. As a human reviewer scanning a pull request that only touched one or two areas of **Core**, I want CSS animations paused during screenshot capture and byte-identical sections tucked inside a native `<details>` disclosure block below changed sections, so that infinite animations like indeterminate `<progress>` do not create noise and my attention goes straight to sections that visually changed.
12. As a human reviewer verifying interactive states (`:hover`, `:focus-visible`, `<dialog>`, `[popover]`, switches, transitions) that static screenshots cannot show, I want a prominent link at the top of the review gallery that opens the live current kitchen-sink page styled with the real LightningCSS-compiled bundle, so that I can click and tab through the page directly in my browser.
13. As a developer reviewing changes from a remote machine over an SSH client, I want a lightweight `review:serve` command bound to a predictable loopback port (configurable via `--host` and `--port`), so that I can port-forward and browse both the Before-and-After screenshot gallery and the live current kitchen sink in my local browser without `file://` limitations.
14. As a developer inspecting live styling before generating screenshots, I want `review:serve` to serve the live kitchen sink even when no screenshots have been generated yet, so that I can jump straight into live inspection over SSH anytime.
15. As a developer working across multiple isolated git worktrees, I want generated visual review output written to a gitignored `.review/` directory inside the current worktree (overwritten on each run, with an optional `--open` flag for local browsing), so that per-branch reviews never collide or dirty git status.
16. As a maintainer preparing for upcoming **Component** and **Layout** polish waves, I want `review` to discover fixture sections dynamically from top-level landmark/section anchors and accept `--fixture` and `--css` overrides (defaulting to the **Core** kitchen sink and **Core** bundle), so that the same tool works for future layer fixtures without code changes.
17. As a developer introducing a brand-new CSS entry point that did not exist in the baseline ref, I want `review` to fall back to empty baseline CSS (browser defaults) with a clear banner in the gallery while failing fast if an existing baseline stylesheet fails to compile, so that new bundles remain reviewable without hiding genuine build errors.
18. As an AI coding agent working in this repository, I want `review` to execute cleanly inside the sandbox and exit after generating `.review/`, and I want clear three-tier verification guidance in the verification guide and agent instructions, so that I run `review` automatically before handing off visual pull requests and share the exact review command/URL with the maintainer.
19. As a maintainer keeping the root repository lean, I want all of these improvements implemented with zero new npm dependencies and without renaming existing npm scripts, so that the lockfile and existing developer muscle memory stay untouched.

## Implementation Decisions

### 1. Sandboxed Virtual-Origin Rendered Harness
- **Virtual-origin interception**: Replace the loopback HTTP fixture server inside the rendered Playwright test suite with browser-context request routing on a virtual origin (`http://fixture.local/`) that serves requested fixture HTML and compiled CSS files directly from disk with appropriate MIME types and path-containment checks.
- **Offline strictness**: Abort any request outside the virtual origin so accidental external network dependencies surface immediately as test failures.
- **Shared browser-fixture seam**: Export the virtual-origin routing helper alongside the canonical viewport definitions (`375×812` mobile, `1280×800` desktop) and theme modes (`light`, `dark`) so the rendered test suite and the visual review capture script share identical rendering conditions and both run cleanly inside the sandbox.
- **Single-section CLI isolation**: Keep the loopback HTTP fixture server solely for the existing single-section `@playwright/cli` inspection script (which requires an HTTP URL and cannot attach Playwright route handlers).

### 2. Cross-Browser CI Workflow
- **Dedicated workflow**: Add a separate cross-browser GitHub Actions workflow on `ubuntu-latest` so the fast primary check workflow remains untouched.
- **Triggers & scope**: Run on `pull_request` and `push` to `main` filtered to stylesheet sources, rendered/unit test directories, root package manifests, and the cross-browser workflow definition itself, plus `workflow_dispatch` for manual runs.
- **Execution & policy**: Use pinned action SHAs matching the existing check workflow, minimal `contents: read` permissions, PR concurrency cancellation, root dependency installation, CSS build, Playwright browser installation (`chromium`, `firefox`, `webkit` with system dependencies, no browser binary cache), and the canonical `test:browsers` command as a blocking check (no `continue-on-error`). Skip docs dependency installation and docs builds in this workflow.

### 3. Minimal Visual Review Capture (`review`)
- **Script naming**: Add `review` and `review:serve` to root npm scripts, matching the repository's existing `base` / `base:subcommand` naming pattern (`worktree` / `worktree:clean`, `format` / `format:check`, `test` / `test:browsers`). Leave all existing script names unchanged.
- **Baseline CSS build**: Resolve the default baseline ref via `git merge-base HEAD main` (falling back to `HEAD` when already on `main`), overridable via `--base=<ref>`. Extract the baseline stylesheet sources into a temporary directory via `git archive` and compile them through the existing CSS build module's configurable source/output directory interface, ensuring zero worktree creation and zero lockfile side effects. Always clean up temporary build directories afterward.
- **Missing vs. broken baseline handling**: If the baseline ref does not contain the requested CSS entry source, treat the baseline stylesheet as empty (browser defaults) and surface a prominent banner in the generated gallery. If the baseline entry source exists but fails to compile, fail fast with the build error.
- **Dynamic section capture**: Default to the standalone **Core** kitchen-sink fixture and compiled **Core** stylesheet, with `--fixture=<path>` and `--css=<bundle>` overrides for future **Component** or **Layout** fixtures. Discover capture targets dynamically from top-level landmark and section anchors (`header[id]`, `main > section[id]`, `footer[id]`).
- **Capture matrix & noise control**: Launch one headless Chromium instance using the shared virtual-origin routing seam, capturing each section across Desktop (`1280×800`) and Mobile (`375×812`) in both Light and Dark themes with Playwright `animations: "disabled"` so infinite animations (such as indeterminate `<progress>`) stay deterministic.
- **Minimal static gallery**: Write generated PNGs and a plain, dependency-free HTML gallery into gitignored `.review/` (overwriting per run; support an optional `--open` flag to launch locally and print the output path and `review:serve` hint). Place a prominent **"Open Live Kitchen Sink"** link at the top pointing to the target fixture path. Display **Before | After** side-by-side image pairs per section; compare Before and After PNG buffers with exact byte equality (`Buffer.equals`) and tuck sections whose four captures are all byte-identical into a native `<details>` disclosure block below changed sections.

### 4. Zero-Dependency SSH Review Server (`review:serve`)
- **Pure Node HTTP server**: Implement a minimal static HTTP server using Node's built-in HTTP module with zero new dependencies (no Vite added to the root package).
- **Predictable SSH-friendly defaults**: Bind to `127.0.0.1` on port `4173` by default, configurable via `--host` and `--port`, and print clickable URLs for both the review gallery (`/`) and the live current kitchen sink.
- **Safe routing**: Serve the `.review/` gallery at `/` (falling back to a helpful page linking directly to the live kitchen sink if `.review/` has not been generated yet), serve the fixture HTML and compiled stylesheets from the repository root with proper MIME types, reject path-traversal attempts with `403`, and return `404` for missing files.

### 5. Verification Documentation & Domain Boundaries
- **Three-tier verification model**: Update the repository's verification guide from two tiers to three tiers:
  1. Automated, zero-LLM-token checks (`check` and `test:browsers`)
  2. On-demand agent visual checks (`inspect:section`)
  3. Human visual review (`review` and `review:serve`), establishing the agent habit of running `review` before handing off CSS/visual pull requests.
- **Agent instruction pointer**: Update the single verification pointer line in the root agent instructions so agents discover `review` and `review:serve` alongside `inspect:section`.
- **Glossary & ADR restraint**: Keep the domain glossary strictly scoped to CSS framework concepts (**Core**, **Component**, **Layout**, **Teaching layer**, **Semantic intent**, **Surface modifier**, **Derived override token**). Do not add a new ADR because all three changes are small and easily reversible; explain the virtual-origin sandbox rationale concisely inline and in the verification guide.

## Testing Decisions

### What Makes a Good Test
- Test external, user-visible contracts—never internal helper choreography or pixel-art aesthetics.
- Keep `npm run check` 100% sandbox-safe and socket-free: tests exercised inside `npm run check` must not bind loopback ports or require external network access.

### Testing Seams (2 Existing Seams, Zero New Frameworks)
1. **Existing Seam — Rendered Playwright + `axe-core` Suite (`test` and `test:browsers`)**:
   - Exercises virtual-origin request interception end-to-end across all existing rendered tests (loading compiled **Core** and **Components** stylesheets and blocking unintended external requests).
   - Verified locally by running the full repository gate strictly inside the sandbox (proving zero loopback dependency in Chromium) and in CI via the new cross-browser workflow across Chromium, Firefox, and WebKit.
2. **Existing Seam — Node Test Runner Script Tests (inside `check`)**:
   - Prior art: existing worktree-cleanup script tests running under `node --test`.
   - Covers the external contract of the new review tooling without opening network sockets:
     - CLI argument parsing, defaults, and clear errors on invalid flags (`--base`, `--fixture`, `--css`, `--port`, `--host`, `--open`).
     - Review gallery HTML generation given Before/After PNG buffers: changed sections rendered side-by-side at the top, byte-identical sections collapsed into `<details>`, fallback banner when baseline lacks the target bundle, and the top "Open Live Kitchen Sink" link pointing to the target fixture.
     - Review HTTP request handler responses for `/` (gallery and not-yet-generated fallback), live fixture HTML, compiled CSS bundles, `404` on missing assets, and `403` on path-traversal attempts.

### Intentionally Outside the Automated Gate
- Full Playwright screenshot capture (`review`) remains outside `check` because it is a human visual review artifact rather than a pass/fail CI check; verify it with a real smoke run during implementation.
- Live GitHub Actions execution of the cross-browser workflow is verified on the pull request itself.

## Out of Scope

- Pixel-diff `<canvas>` overlays, diff percentage thresholds, height-delta padding math, or interactive filter-pill dashboards in the visual review page.
- Dual-iframe `srcdoc` split-screen comparison or synchronized iframe scrolling.
- Adding Vite, live-reload watchers, or any new npm dependencies to the root package.
- Automated GitHub PR screenshot upload bots, orphan asset branches, or committing golden-PNG snapshots to git.
- Modifying the worktree bootstrap script or renaming existing npm scripts.
- Adding new ADRs or adding internal test/tooling terms to the CSS framework glossary.
- Changing any **Core**, **Component**, or **Layout** stylesheet rules.

## Further Notes

- Implement in an isolated git worktree branched from `main` (never directly on `main`), keeping `npm run check` green before every commit and pull request.
- Over SSH, maintainers can forward the default review port (for example, `ssh -L 4173:127.0.0.1:4173 <host>`), run `npm run review:serve`, and browse both the Before-and-After gallery and the live current kitchen sink in their local browser.
- The existing `inspect:section` script remains untouched for targeted single-section agent debugging (such as inspecting specific states or accessibility snapshots).
