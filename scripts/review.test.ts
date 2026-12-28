import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { PNG } from "pngjs";
import { CSS_ENTRY_POINTS } from "../src/build-css.ts";
import {
  buildBaselineCss,
  comparePngBuffers,
  DEFAULT_REVIEW_FIXTURE,
  formatReviewStdout,
  parseReviewArgs,
  renderReviewGalleryHtml,
  resolveBaseRef,
  type ReviewSectionModel,
} from "./review.ts";
import { REPO_ROOT } from "../tests/rendered/fixture-paths.ts";

function runGit(cwd: string, args: string[]): string {
  return execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

async function createTempGitRepo(): Promise<{
  repoDir: string;
  cleanup: () => Promise<void>;
}> {
  const repoDir = await fs.mkdtemp(
    path.join(os.tmpdir(), "no-more-css-review-test-")
  );
  runGit(repoDir, ["init", "-b", "main"]);
  runGit(repoDir, ["config", "user.name", "Test User"]);
  runGit(repoDir, ["config", "user.email", "test@example.com"]);
  return {
    repoDir,
    cleanup: () => fs.rm(repoDir, { recursive: true, force: true }),
  };
}

function createSolidPng(
  width: number,
  height: number,
  rgba: readonly [number, number, number, number],
  paint?: (png: PNG) => void
): Buffer {
  const png = new PNG({ width, height });
  for (let i = 0; i < png.data.length; i += 4) {
    png.data[i] = rgba[0];
    png.data[i + 1] = rgba[1];
    png.data[i + 2] = rgba[2];
    png.data[i + 3] = rgba[3];
  }
  if (paint) {
    paint(png);
  }
  return PNG.sync.write(png);
}

function setPixel(
  png: PNG,
  x: number,
  y: number,
  rgba: readonly [number, number, number, number]
): void {
  const idx = (y * png.width + x) * 4;
  png.data[idx] = rgba[0];
  png.data[idx + 1] = rgba[1];
  png.data[idx + 2] = rgba[2];
  png.data[idx + 3] = rgba[3];
}

function createDiagonalEdgePng(aaGray: number): Buffer {
  return createSolidPng(12, 12, [255, 255, 255, 255], (png) => {
    for (let y = 0; y < 12; y++) {
      for (let x = 0; x < 12; x++) {
        if (x < y) {
          setPixel(png, x, y, [0, 0, 0, 255]);
        } else if (x === y) {
          setPixel(png, x, y, [aaGray, aaGray, aaGray, 255]);
        }
      }
    }
  });
}

function makeSection(
  id: string,
  label: string,
  changed: boolean,
  diffPercent = changed ? 3.42 : 0
): ReviewSectionModel {
  const viewports = ["mobile", "desktop"] as const;
  const themes = ["light", "dark"] as const;
  const captures = viewports.flatMap((viewport) =>
    themes.map((theme) => ({
      viewport,
      theme,
      beforeFile: `images/${id}-${viewport}-${theme}-before.png`,
      afterFile: `images/${id}-${viewport}-${theme}-after.png`,
      diffFile: changed ? `images/${id}-${viewport}-${theme}-diff.png` : null,
      changed,
      diffPercent: changed ? diffPercent : 0,
    }))
  );
  return { id, label, captures };
}

describe("scripts/review.ts", () => {
  describe("parseReviewArgs", () => {
    it("returns defaults when given no arguments", () => {
      assert.deepEqual(parseReviewArgs([]), {
        base: undefined,
        fixture: "tests/fixtures/core-kitchen-sink.html",
        css: "core",
        open: false,
      });
    });

    it("parses explicit --base, --fixture, --css, and --open flags", () => {
      assert.deepEqual(
        parseReviewArgs([
          "--base=main",
          "--fixture=tests/fixtures/components.html",
          "--css=components",
          "--open",
        ]),
        {
          base: "main",
          fixture: "tests/fixtures/components.html",
          css: "components",
          open: true,
        }
      );
    });

    it("parses space-separated --base, --fixture, and --css flags", () => {
      assert.deepEqual(
        parseReviewArgs([
          "--base",
          "main",
          "--fixture",
          "tests/fixtures/components.html",
          "--css",
          "components",
          "--open",
        ]),
        {
          base: "main",
          fixture: "tests/fixtures/components.html",
          css: "components",
          open: true,
        }
      );
    });

    it("maps dist and filename CSS bundle forms to entry names", () => {
      assert.equal(parseReviewArgs(["--css=dist/core.min.css"]).css, "core");
      assert.equal(parseReviewArgs(["--css=core.min.css"]).css, "core");
      assert.equal(parseReviewArgs(["--css=index.css"]).css, "index");
      assert.equal(parseReviewArgs(["--css=dist/colors.css"]).css, "colors");
    });

    it("rejects unknown, empty, missing-value, or traversal flags", () => {
      assert.throws(() => parseReviewArgs(["--unknown"]), /Unknown option/i);
      assert.throws(() => parseReviewArgs(["--base="]), /--base/i);
      assert.throws(() => parseReviewArgs(["--base"]), /--base/i);
      assert.throws(() => parseReviewArgs(["--base", "--open"]), /--base/i);
      assert.throws(() => parseReviewArgs(["--fixture="]), /--fixture/i);
      assert.throws(() => parseReviewArgs(["--fixture"]), /--fixture/i);
      assert.throws(
        () => parseReviewArgs(["--fixture", "--css=core"]),
        /--fixture/i
      );
      assert.throws(
        () => parseReviewArgs(["--fixture=../../etc/passwd"]),
        /--fixture/i
      );
      assert.throws(
        () => parseReviewArgs(["--fixture", "tests/%2e%2e/%2e%2e/etc/passwd"]),
        /--fixture/i
      );
      assert.throws(() => parseReviewArgs(["--css"]), /--css/i);
      assert.throws(() => parseReviewArgs(["--css", "--open"]), /--css/i);
      assert.throws(() => parseReviewArgs(["--css=nonexistent"]), /--css/i);
      assert.throws(
        () => parseReviewArgs(["positional"]),
        /Unexpected argument/i
      );
    });
  });

  describe("comparePngBuffers", () => {
    it("reports identical images as unchanged and detects real pixel differences with percentage and diff PNG", () => {
      const before = createSolidPng(10, 10, [255, 255, 255, 255]);
      const same = createSolidPng(10, 10, [255, 255, 255, 255]);

      const unchanged = comparePngBuffers(before, same);
      assert.equal(unchanged.changed, false);
      assert.equal(unchanged.mismatchedPixels, 0);
      assert.equal(unchanged.totalPixels, 100);
      assert.equal(unchanged.diffPercent, 0);
      assert.equal(unchanged.dimensionChanged, false);
      assert.equal(unchanged.diffBuffer, null);

      const after = createSolidPng(10, 10, [255, 255, 255, 255], (png) => {
        for (let y = 0; y < 5; y++) {
          for (let x = 0; x < 5; x++) {
            setPixel(png, x, y, [0, 0, 0, 255]);
          }
        }
      });

      const changed = comparePngBuffers(before, after);
      assert.equal(changed.changed, true);
      assert.equal(changed.mismatchedPixels, 25);
      assert.equal(changed.totalPixels, 100);
      assert.equal(changed.diffPercent, 25);
      assert.equal(changed.dimensionChanged, false);
      assert.ok(changed.diffBuffer instanceof Buffer);

      const decodedDiff = PNG.sync.read(changed.diffBuffer);
      assert.equal(decodedDiff.width, 10);
      assert.equal(decodedDiff.height, 10);
    });

    it("ignores subpixel anti-aliasing differences along high-contrast edges", () => {
      const before = createDiagonalEdgePng(160);
      const after = createDiagonalEdgePng(80);
      assert.equal(before.equals(after), false);

      const result = comparePngBuffers(before, after);
      assert.equal(result.changed, false);
      assert.equal(result.mismatchedPixels, 0);
      assert.equal(result.diffPercent, 0);
      assert.equal(result.diffBuffer, null);
    });

    it("handles Before/After dimension mismatches safely without throwing", () => {
      const before = createSolidPng(10, 10, [255, 255, 255, 255]);
      const taller = createSolidPng(10, 12, [255, 255, 255, 255]);

      const heightDiff = comparePngBuffers(before, taller);
      assert.equal(heightDiff.changed, true);
      assert.equal(heightDiff.dimensionChanged, true);
      assert.equal(heightDiff.beforeWidth, 10);
      assert.equal(heightDiff.beforeHeight, 10);
      assert.equal(heightDiff.afterWidth, 10);
      assert.equal(heightDiff.afterHeight, 12);
      assert.equal(heightDiff.mismatchedPixels, 20);
      assert.equal(heightDiff.totalPixels, 120);
      assert.ok(Math.abs(heightDiff.diffPercent - (20 / 120) * 100) < 1e-9);
      assert.ok(heightDiff.diffBuffer instanceof Buffer);

      const decodedHeightDiff = PNG.sync.read(heightDiff.diffBuffer);
      assert.equal(decodedHeightDiff.width, 10);
      assert.equal(decodedHeightDiff.height, 12);

      // Also verify simultaneous wider + shorter mismatch
      const widerShorter = createSolidPng(12, 8, [255, 255, 255, 255]);
      const bothDiff = comparePngBuffers(before, widerShorter);
      assert.equal(bothDiff.changed, true);
      assert.equal(bothDiff.dimensionChanged, true);
      // 10x8 overlap matches; 2x8 added on right (16) + 10x2 removed on bottom (20) = 36
      assert.equal(bothDiff.mismatchedPixels, 36);
      assert.equal(bothDiff.totalPixels, 120);
      assert.ok(bothDiff.diffBuffer instanceof Buffer);

      const decodedBothDiff = PNG.sync.read(bothDiff.diffBuffer);
      assert.equal(decodedBothDiff.width, 12);
      assert.equal(decodedBothDiff.height, 10);
    });
  });

  describe("renderReviewGalleryHtml", () => {
    it("places changed sections first and collapses unchanged sections into <details>", () => {
      const html = renderReviewGalleryHtml({
        baseRef: "abc1234",
        fixturePath: "tests/fixtures/core-kitchen-sink.html",
        cssBundle: "core",
        missingBaseline: false,
        sections: [
          makeSection("typography", "Typography", false),
          makeSection("buttons-intents", "Buttons & Intents", true),
        ],
      });

      assert.match(
        html,
        /<a[^>]+href="\.\.\/tests\/fixtures\/core-kitchen-sink\.html"[^>]*>Open Live Kitchen Sink<\/a>/
      );
      assert.doesNotMatch(html, /data-missing-baseline/);

      const detailsStart = html.indexOf("<details");
      assert.ok(detailsStart > -1, "expected <details> block for unchanged");
      assert.match(html, /<summary>Unchanged sections \(1\)<\/summary>/);

      const changedPos = html.indexOf("Buttons &amp; Intents");
      const unchangedPos = html.indexOf("Typography");
      assert.ok(
        changedPos > -1 && changedPos < detailsStart,
        "changed section should render before <details>"
      );
      assert.ok(
        unchangedPos > detailsStart,
        "unchanged section should render inside <details>"
      );
      assert.match(html, /images\/buttons-intents-desktop-light-before\.png/);
      assert.match(html, /images\/buttons-intents-desktop-light-after\.png/);
      assert.match(html, /images\/buttons-intents-desktop-light-diff\.png/);
      assert.match(html, /<figcaption>Diff<\/figcaption>/);
      assert.match(html, /3\.42% changed/);
      assert.doesNotMatch(html, /images\/typography-desktop-light-diff\.png/);
    });

    it("formats tiny non-zero change percentages cleanly and notes dimension changes", () => {
      const section: ReviewSectionModel = {
        id: "footer",
        label: "Footer",
        captures: [
          {
            viewport: "desktop",
            theme: "light",
            beforeFile: "images/footer-desktop-light-before.png",
            afterFile: "images/footer-desktop-light-after.png",
            diffFile: "images/footer-desktop-light-diff.png",
            changed: true,
            diffPercent: 0.004,
            dimensionChanged: true,
          },
          {
            viewport: "mobile",
            theme: "dark",
            beforeFile: "images/footer-mobile-dark-before.png",
            afterFile: "images/footer-mobile-dark-after.png",
            diffFile: null,
            changed: false,
            diffPercent: 0,
          },
        ],
      };

      const html = renderReviewGalleryHtml({
        baseRef: "main",
        fixturePath: "tests/fixtures/core-kitchen-sink.html",
        cssBundle: "core",
        missingBaseline: false,
        sections: [section],
      });

      assert.match(html, /&lt;0\.01% changed/);
      assert.match(html, /resized/i);
      assert.match(html, /images\/footer-desktop-light-diff\.png/);
      assert.doesNotMatch(html, /images\/footer-mobile-dark-diff\.png/);
    });

    it("renders a prominent banner when missingBaseline is true and escapes HTML metadata", () => {
      const html = renderReviewGalleryHtml({
        baseRef: "feature/<bad>&ref",
        fixturePath: "tests/fixtures/core-kitchen-sink.html",
        cssBundle: "components",
        missingBaseline: true,
        sections: [makeSection("primitives", "Primitives", true)],
      });

      assert.match(html, /data-missing-baseline/);
      assert.match(html, /browser defaults/i);
      assert.match(html, /feature\/&lt;bad&gt;&amp;ref/);
      assert.doesNotMatch(html, /feature\/<bad>&ref/);
    });
  });

  describe("formatReviewStdout", () => {
    it("prints exact relative paths and change percentages for changed captures only", () => {
      const sections: ReviewSectionModel[] = [
        makeSection("typography", "Typography", false),
        {
          id: "buttons-intents",
          label: "Buttons & Intents",
          captures: [
            {
              viewport: "desktop",
              theme: "light",
              beforeFile: "images/buttons-intents-desktop-light-before.png",
              afterFile: "images/buttons-intents-desktop-light-after.png",
              diffFile: "images/buttons-intents-desktop-light-diff.png",
              changed: true,
              diffPercent: 4.75,
              dimensionChanged: false,
            },
            {
              viewport: "mobile",
              theme: "dark",
              beforeFile: "images/buttons-intents-mobile-dark-before.png",
              afterFile: "images/buttons-intents-mobile-dark-after.png",
              diffFile: null,
              changed: false,
              diffPercent: 0,
              dimensionChanged: false,
            },
          ],
        },
      ];

      const output = formatReviewStdout(sections);

      assert.match(output, /\.review\/index\.html \(1 changed, 1 unchanged\)/);
      assert.match(output, /Changed captures \(1\):/);
      assert.match(
        output,
        /#buttons-intents \(desktop, light\) — 4\.75% changed/
      );
      assert.match(
        output,
        /\.review\/images\/buttons-intents-desktop-light-before\.png/
      );
      assert.match(
        output,
        /\.review\/images\/buttons-intents-desktop-light-after\.png/
      );
      assert.match(
        output,
        /\.review\/images\/buttons-intents-desktop-light-diff\.png/
      );
      assert.doesNotMatch(output, /buttons-intents-mobile-dark/);
      assert.doesNotMatch(output, /typography/);
      assert.match(output, /npm run review:serve/);
    });

    it("reports when no captures changed", () => {
      const output = formatReviewStdout([
        makeSection("typography", "Typography", false),
      ]);

      assert.match(output, /\.review\/index\.html \(0 changed, 1 unchanged\)/);
      assert.match(output, /Changed captures: none/);
      assert.doesNotMatch(output, /typography/);
    });
  });

  describe("resolveBaseRef", () => {
    it("returns HEAD on main, merge-base on feature branch, and validates explicit ref", async () => {
      const repo = await createTempGitRepo();
      try {
        await fs.writeFile(path.join(repo.repoDir, "a.txt"), "1\n");
        runGit(repo.repoDir, ["add", "a.txt"]);
        runGit(repo.repoDir, ["commit", "-m", "base"]);
        const baseSha = runGit(repo.repoDir, ["rev-parse", "HEAD"]);

        assert.equal(resolveBaseRef(repo.repoDir), "HEAD");
        assert.equal(resolveBaseRef(repo.repoDir, baseSha), baseSha);
        assert.throws(
          () => resolveBaseRef(repo.repoDir, "does-not-exist-ref"),
          /Invalid --base ref/i
        );

        runGit(repo.repoDir, ["checkout", "-b", "feat/branch"]);
        await fs.writeFile(path.join(repo.repoDir, "b.txt"), "2\n");
        runGit(repo.repoDir, ["add", "b.txt"]);
        runGit(repo.repoDir, ["commit", "-m", "branch"]);

        assert.equal(resolveBaseRef(repo.repoDir), baseSha);
      } finally {
        await repo.cleanup();
      }
    });
  });

  describe("buildBaselineCss", () => {
    const coreEntry = CSS_ENTRY_POINTS.find((e) => e.name === "core")!;

    it("falls back to empty CSS with missingBaseline=true when entry source is absent", async () => {
      const repo = await createTempGitRepo();
      try {
        await fs.mkdir(path.join(repo.repoDir, "src"), { recursive: true });
        await fs.writeFile(
          path.join(repo.repoDir, "src", "other.css"),
          "body { margin: 0; }\n"
        );
        runGit(repo.repoDir, ["add", "src/other.css"]);
        runGit(repo.repoDir, ["commit", "-m", "without core.css"]);

        const result = await buildBaselineCss({
          repoRoot: repo.repoDir,
          baseRef: "HEAD",
          entry: coreEntry,
        });

        assert.deepEqual(result, {
          missingBaseline: true,
          css: "",
          minCss: "",
        });
      } finally {
        await repo.cleanup();
      }
    });

    it("fails fast when an existing baseline entry source fails to compile", async () => {
      const repo = await createTempGitRepo();
      try {
        await fs.mkdir(path.join(repo.repoDir, "src"), { recursive: true });
        await fs.writeFile(
          path.join(repo.repoDir, "src", "core.css"),
          '@import "./does-not-exist.css";\n'
        );
        runGit(repo.repoDir, ["add", "src/core.css"]);
        runGit(repo.repoDir, ["commit", "-m", "broken core.css"]);

        await assert.rejects(
          () =>
            buildBaselineCss({
              repoRoot: repo.repoDir,
              baseRef: "HEAD",
              entry: coreEntry,
            }),
          /does-not-exist\.css|No such file|not found|error/i
        );
      } finally {
        await repo.cleanup();
      }
    });

    it("compiles an existing valid baseline entry source", async () => {
      const repo = await createTempGitRepo();
      try {
        await fs.mkdir(path.join(repo.repoDir, "src"), { recursive: true });
        await fs.writeFile(
          path.join(repo.repoDir, "src", "core.css"),
          "body { margin: 0; }\n"
        );
        runGit(repo.repoDir, ["add", "src/core.css"]);
        runGit(repo.repoDir, ["commit", "-m", "valid core.css"]);

        const result = await buildBaselineCss({
          repoRoot: repo.repoDir,
          baseRef: "HEAD",
          entry: coreEntry,
        });

        assert.equal(result.missingBaseline, false);
        assert.match(result.css, /margin:\s*0/);
        assert.match(result.minCss, /margin:0/);
      } finally {
        await repo.cleanup();
      }
    });
  });

  describe("default Core kitchen-sink fixture landmarks", () => {
    it("gives header, main sections, and footer stable anchor IDs for review discovery", async () => {
      const fixtureHtml = await fs.readFile(
        path.join(REPO_ROOT, DEFAULT_REVIEW_FIXTURE),
        "utf8"
      );

      assert.match(fixtureHtml, /<header\s+[^>]*id="[^"]+"/);
      assert.match(fixtureHtml, /<section\s+[^>]*id="[^"]+"/);
      assert.match(fixtureHtml, /<footer\s+[^>]*id="footer"/);
    });
  });
});
