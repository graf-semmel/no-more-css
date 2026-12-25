# 03: Local Before/After visual review capture (`review`)

**What to build:** Add a zero-new-dependency `npm run review` command that builds baseline CSS from `git merge-base HEAD main` (or `HEAD` when on `main`, overridable via `--base`), renders both baseline and current CSS against the current branch's HTML fixture across Desktop (`1280×800`) and Mobile (`375×812`) in Light and Dark themes using the shared virtual-origin sandbox seam, and writes a minimal static Before-and-After HTML gallery into gitignored `.review/` (with an optional `--open` flag). Discover fixture sections dynamically so `--fixture` and `--css` overrides work seamlessly for future **Component** and **Layout** fixtures, pause animations during capture, link directly to the live fixture at the top of the gallery, and collapse byte-identical sections into a native `<details>` block.

**Blocked by:** 01 (Sandboxed virtual-origin rendered test harness)

**Status:** done

- [x] `npm run review` builds baseline CSS from `merge-base(HEAD, main)` (or `HEAD` on `main`, overridable via `--base=<ref>`) into a temporary directory via `git archive` and the existing CSS build API, cleaning up temporary files afterward
- [x] When the baseline ref lacks the requested CSS entry source, review compares against empty CSS (browser defaults) and displays a clear banner in the gallery; when the baseline entry source exists but fails to compile, review fails fast with the build error
- [x] Default capture targets the standalone **Core** kitchen-sink fixture and compiled **Core** bundle while supporting `--fixture=<path>`, `--css=<bundle>`, and `--open` flags, dynamically discovering top-level landmark and section anchors (`header[id]`, `main > section[id]`, `footer[id]`)
- [x] Captures Desktop + Mobile × Light + Dark screenshots in a single headless Chromium session via the shared virtual-origin routing seam with animations disabled (`animations: "disabled"`) so infinite animations stay deterministic
- [x] Writes a plain, dependency-free HTML gallery into gitignored `.review/` (overwriting per run) with a prominent top link to the live kitchen sink, side-by-side **Before | After** image pairs for changed sections, and byte-identical sections (`Buffer.equals`) collapsed inside a native `<details>` disclosure block
- [x] Adds socket-free script unit tests under the Node test runner verifying CLI flag parsing/validation and gallery HTML generation (changed vs. collapsed sections, missing-baseline banner, and live fixture link), verified via `npm run check` and a live smoke run of `npm run review`

## Comments

- Merged on `feat/verification-sandbox-ci-and-visual-review` at `fecff45` (code review polish merged at `ad5b885`).
