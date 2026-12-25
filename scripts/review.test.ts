import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { CSS_ENTRY_POINTS } from "../src/build-css.ts";
import {
  buildBaselineCss,
  parseReviewArgs,
  renderReviewGalleryHtml,
  resolveBaseRef,
  type ReviewSectionModel,
} from "./review.ts";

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

function makeSection(
  id: string,
  label: string,
  changed: boolean
): ReviewSectionModel {
  const beforePng = Buffer.from([137, 80, 78, 71, 1, 2, 3, 4]);
  const afterPng = changed
    ? Buffer.from([137, 80, 78, 71, 9, 9, 9, 9])
    : Buffer.from(beforePng);
  const viewports = ["mobile", "desktop"] as const;
  const themes = ["light", "dark"] as const;
  const captures = viewports.flatMap((viewport) =>
    themes.map((theme) => ({
      viewport,
      theme,
      beforeFile: `images/${id}-${viewport}-${theme}-before.png`,
      afterFile: `images/${id}-${viewport}-${theme}-after.png`,
      changed: !beforePng.equals(afterPng),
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
});
