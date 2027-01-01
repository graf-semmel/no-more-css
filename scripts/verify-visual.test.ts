import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { PNG } from "pngjs";
import { buildAllCss } from "../src/build-css.ts";
import { REPO_ROOT } from "../tests/rendered/fixture-paths.ts";
import {
  assertCoreDistExists,
  launchBrowser,
  resolveBrowserNames,
} from "../tests/rendered/harness.ts";
import {
  compareAndCompositePngs,
  formatDiffStdout,
  parseDiffArgs,
  parseInspectArgs,
  runDiff,
  runInspect,
} from "./verify-visual.ts";

function makeSolidPng(
  width: number,
  height: number,
  r: number,
  g: number,
  b: number
): Buffer {
  const png = new PNG({ width, height });
  for (let i = 0; i < png.data.length; i += 4) {
    png.data[i] = r;
    png.data[i + 1] = g;
    png.data[i + 2] = b;
    png.data[i + 3] = 255;
  }
  return PNG.sync.write(png);
}

describe("scripts/verify-visual.ts", () => {
  describe("CLI parsing", () => {
    it("parses inspect defaults and flags including --png with --out", () => {
      const defaults = parseInspectArgs(["#forms-sibling"]);
      assert.equal(defaults.section, "#forms-sibling");
      assert.equal(defaults.css, "core");
      assert.equal(defaults.theme, "light");
      assert.equal(defaults.png, false);
      assert.equal(defaults.noBuild, false);

      const custom = parseInspectArgs([
        "primitives",
        "--theme=dark",
        "--viewport=375x812",
        "--css=components",
        "--png",
        "--out=/tmp/test-shot.png",
        "--no-build",
      ]);
      assert.equal(custom.section, "#primitives");
      assert.equal(custom.css, "components");
      assert.equal(custom.theme, "dark");
      assert.equal(custom.width, 375);
      assert.equal(custom.height, 812);
      assert.equal(custom.png, true);
      assert.equal(custom.outPath, "/tmp/test-shot.png");
      assert.equal(custom.noBuild, true);
    });

    it("rejects invalid flags and --fixture path traversal", () => {
      assert.throws(() => parseInspectArgs([]), /Missing section/);
      assert.throws(() => parseInspectArgs(["#a", "--section=#b"]), /not both/);
      assert.throws(
        () => parseInspectArgs(["#a", "--theme="]),
        /--theme requires/
      );
      assert.throws(
        () => parseInspectArgs(["#a", "--theme", "--png"]),
        /ambiguous|--theme/
      );
      assert.throws(
        () => parseDiffArgs(["--fixture=../../etc/passwd"]),
        /within the repository root/
      );
      assert.throws(
        () => parseDiffArgs(["--css=unknown"]),
        /Invalid --css value/
      );
    });
  });

  describe("compareAndCompositePngs", () => {
    it("returns unchanged and null composite for identical PNGs", () => {
      const img = makeSolidPng(40, 20, 255, 255, 255);
      const result = compareAndCompositePngs(img, img);
      assert.equal(result.changed, false);
      assert.equal(result.compositeBuffer, null);
      assert.equal(result.layout, null);
    });

    it("uses horizontal composite layout when combined width <= 1600", () => {
      const before = makeSolidPng(40, 20, 255, 255, 255);
      const after = makeSolidPng(40, 20, 0, 0, 0);
      const result = compareAndCompositePngs(before, after);
      assert.equal(result.changed, true);
      assert.equal(result.layout, "horizontal");
      assert.ok(result.compositeBuffer);

      const png = PNG.sync.read(result.compositeBuffer);
      assert.equal(png.width, 124);
      assert.equal(png.height, 20);
      // Divider pixel at x=40 must be opaque
      assert.equal(png.data[40 * 4 + 3], 255);
    });

    it("uses vertical composite layout when horizontal width > 1600", () => {
      const before = makeSolidPng(600, 20, 255, 255, 255);
      const after = makeSolidPng(600, 20, 0, 0, 0);
      const result = compareAndCompositePngs(before, after);
      assert.equal(result.changed, true);
      assert.equal(result.layout, "vertical");
      assert.ok(result.compositeBuffer);

      const png = PNG.sync.read(result.compositeBuffer);
      assert.equal(png.width, 600);
      assert.equal(png.height, 64);
    });

    it("handles mismatched dimensions with opaque padding", () => {
      const before = makeSolidPng(40, 20, 255, 255, 255);
      const after = makeSolidPng(40, 30, 255, 255, 255);
      const result = compareAndCompositePngs(before, after);
      assert.equal(result.changed, true);
      assert.equal(result.dimensionChanged, true);
      assert.ok(result.compositeBuffer);

      const png = PNG.sync.read(result.compositeBuffer);
      const bottomLeftAlpha = png.data[(25 * png.width + 5) * 4 + 3];
      assert.equal(bottomLeftAlpha, 255);
    });
  });

  describe("formatDiffStdout", () => {
    it("prints one clean line when unchanged and composite paths when changed", () => {
      const clean = formatDiffStdout(
        [{ id: "hero", label: "Hero", captures: [] }],
        "abcdef1234567890abcdef1234567890abcdef12"
      );
      assert.equal(
        clean,
        "Visual diff clean (0/1 sections changed vs abcdef1)."
      );

      const changed = formatDiffStdout(
        [
          {
            id: "tables",
            label: "Tables",
            captures: [
              {
                viewport: "desktop",
                theme: "light",
                compositeFile: "tables-desktop-light.png",
                changed: true,
                diffPercent: 1.25,
                dimensionChanged: false,
              },
            ],
          },
        ],
        "HEAD",
        ".review"
      );
      assert.match(changed, /1\/1 sections changed vs HEAD/);
      assert.match(changed, /-> \.review\/tables-desktop-light\.png/);
    });
  });

  describe("isolated build check", () => {
    it("builds all CSS bundles into a temp directory without touching repo dist", async () => {
      const tmpDist = await fs.mkdtemp(
        path.join(os.tmpdir(), "no-more-css-build-test-")
      );
      try {
        const built = await buildAllCss({ outDir: tmpDist });
        assert.ok(built.length >= 4);
        await fs.access(path.join(tmpDist, "core.min.css"));
      } finally {
        await fs.rm(tmpDist, { recursive: true, force: true });
      }
    });
  });

  describe("browser smoke tests", () => {
    it("inspects text-only by default and writes PNG for --open and --focus across browsers", async () => {
      assertCoreDistExists();
      const tmpDir = await fs.mkdtemp(
        path.join(os.tmpdir(), "no-more-css-inspect-test-")
      );

      try {
        for (const browserName of resolveBrowserNames()) {
          const browser = await launchBrowser(browserName);
          try {
            const textRes = await runInspect(
              parseInspectArgs([
                "#forms-sibling",
                "--no-build",
                `--browser=${browserName}`,
              ]),
              { browser, repoRoot: REPO_ROOT }
            );
            assert.equal(textRes.pngPath, null);
            assert.equal(textRes.overflowX, false);
            assert.match(textRes.stdout, /#forms-sibling \| light 1280x800/);
            assert.ok(textRes.aria.length > 0);

            const dialogOut = path.join(tmpDir, `${browserName}-dialog.png`);
            const dialogRes = await runInspect(
              parseInspectArgs([
                "#primitives",
                "--open=#sample-dialog",
                "--png",
                `--out=${dialogOut}`,
                "--no-build",
              ]),
              { browser, repoRoot: REPO_ROOT }
            );
            assert.equal(dialogRes.captureScope, "viewport");
            assert.equal(dialogRes.pngWidth, 1280);
            assert.equal(dialogRes.pngHeight, 800);

            const focusOut = path.join(tmpDir, `${browserName}-focus.png`);
            const focusRes = await runInspect(
              parseInspectArgs([
                "#primitives",
                "--focus=summary",
                "--png",
                `--out=${focusOut}`,
                "--no-build",
              ]),
              { browser, repoRoot: REPO_ROOT }
            );
            assert.equal(focusRes.captureScope, "section");
            assert.ok((focusRes.pngBytes ?? 0) > 0);
          } finally {
            await browser.close();
          }
        }
      } finally {
        await fs.rm(tmpDir, { recursive: true, force: true });
      }
    });

    it("diff reports clean vs HEAD and throws when --css does not match fixture", async () => {
      assertCoreDistExists();
      const tmpReview = await fs.mkdtemp(
        path.join(os.tmpdir(), "no-more-css-diff-test-")
      );
      const browser = await launchBrowser("chromium");

      try {
        const clean = await runDiff(
          parseDiffArgs(["--base=HEAD", "--no-build"]),
          { browser, reviewDir: tmpReview, repoRoot: REPO_ROOT }
        );
        assert.match(clean.stdout, /^Visual diff clean \(0\/\d+ sections/);
        await fs.access(path.join(tmpReview, "index.html"));

        await assert.rejects(
          () =>
            runDiff(
              parseDiffArgs(["--base=HEAD", "--css=components", "--no-build"]),
              { browser, reviewDir: tmpReview, repoRoot: REPO_ROOT }
            ),
          /did not request CSS bundle "components"/
        );
      } finally {
        await browser.close();
        await fs.rm(tmpReview, { recursive: true, force: true });
      }
    });
  });
});
