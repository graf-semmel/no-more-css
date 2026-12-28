# 02: Perceptual pixel-diff visual review gallery and footer landmark

**What to build:** Upgrade the on-the-fly Git-base visual review generator (keeping zero committed Golden PNGs) to compare Before and After screenshots with perceptual pixel diffing (`pixelmatch` + `pngjs`) so subpixel anti-aliasing noise stays quiet, real changes render with a third highlighted Diff image and percentage-changed metric, and AI agents get the exact changed image paths printed directly to stdout—while giving the **Core** kitchen-sink footer a stable anchor ID so every top-level landmark is captured.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] Visual review comparison uses `pixelmatch` and `pngjs` (pure JS, zero native binaries) with anti-aliasing tolerance instead of raw PNG buffer byte equality, handling Before/After dimension mismatches safely without throwing.
- [ ] For every capture with visual changes, the review generator writes a highlighted Diff PNG alongside Before and After, renders all three with a `% changed` indicator in the HTML review gallery, and keeps unchanged sections collapsed inside `<details>`.
- [ ] The review command prints the exact relative paths and change percentages of all changed captures directly to stdout so agents can inspect changed artifacts without parsing HTML.
- [ ] The **Core** kitchen-sink footer landmark carries a stable anchor ID (`id="footer"`) so header, every main section, and footer are all discovered and captured across desktop, mobile, light, and dark modes.
- [ ] Automated unit tests cover perceptual diff detection (anti-aliasing tolerance, changed pixel percentage, dimension mismatch safety), Before/After/Diff gallery HTML rendering, and agent-readable stdout output, and the full repository gate (`npm run check`) passes cleanly inside the sandbox.
