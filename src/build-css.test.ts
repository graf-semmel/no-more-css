import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import zlib from "node:zlib";
import { bundle } from "lightningcss";
import {
  assertNoWarnings,
  BASELINE_2024_TARGETS,
  buildAllCss,
  buildEntryPoint,
  bundleCssString,
  CSS_ENTRY_POINTS,
} from "./build-css.ts";

const execFileAsync = promisify(execFile);
const SRC_DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(SRC_DIR, "..");

const SAMPLE_BASELINE_CSS = `
@layer reset, theme, base, layout, components, utilities;

@layer theme {
  :root {
    color-scheme: light dark;
    --primary: light-dark(oklch(0.55 0.2 260), oklch(0.75 0.18 260));
  }
}

@layer components {
  .card {
    background: var(--card-bg, color-mix(in oklch, var(--primary) 15%, Canvas));

    &:has(> img) {
      padding: 0;
    }

    & .title {
      font-weight: 600;
    }
  }
}
`;

describe("bundleCssString", () => {
  for (const minify of [false, true]) {
    it(`preserves Baseline 2024+ syntax without downleveling (minify=${minify})`, () => {
      const output = bundleCssString(SAMPLE_BASELINE_CSS, {
        filename: "sample.css",
        minify,
      });

      assert.match(output, /@layer\s+reset/);
      assert.match(output, /@layer\s+theme/);
      assert.match(output, /@layer\s+components/);
      assert.match(output, /light-dark\(/);
      assert.match(output, /color-mix\(\s*in oklch,/);
      assert.match(output, /:has\(/);
      assert.match(output, /&:has\(/);
      assert.match(output, /&\s*\.title/);
    });
  }
  it("throws on non-empty LightningCSS warnings with file and location details", () => {
    assert.doesNotThrow(() => assertNoWarnings([], "clean.css"));

    assert.throws(
      () =>
        assertNoWarnings(
          [
            {
              message: "Unknown at rule: @bogus",
              type: "AtRuleInvalid",
              loc: { filename: "sample.css", line: 3, column: 5 },
            },
          ],
          "sample.css"
        ),
      /sample\.css:3:5: Unknown at rule: @bogus/
    );

    assert.throws(
      () =>
        bundleCssString(
          ":root { color: red; } ::bogus-pseudo { color: blue; }",
          {
            filename: "warn-fixture.css",
          }
        ),
      /warn-fixture\.css:1:24:.*bogus-pseudo/
    );
  });
});

describe("buildAllCss", () => {
  it("builds bundled and minified distribution files for all 4 entry points", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "no-more-css-"));
    try {
      const results = await buildAllCss({ outDir: tmpDir });
      const names = results.map((entry) => entry.name);
      assert.deepEqual(
        names,
        CSS_ENTRY_POINTS.map((entry) => entry.name)
      );
      assert.deepEqual(names, ["index", "core", "components", "colors"]);

      for (const entry of results) {
        const bundled = await fs.readFile(entry.outputPath);
        const minified = await fs.readFile(entry.minifiedOutputPath);
        const expectedGzipBytes = zlib.gzipSync(minified, {
          level: 9,
        }).byteLength;

        assert.ok(bundled.length > 0, `${entry.name}.css should not be empty`);
        assert.ok(
          minified.length > 0,
          `${entry.name}.min.css should not be empty`
        );
        assert.ok(
          minified.length <= bundled.length,
          `${entry.name}.min.css should not be larger than ${entry.name}.css`
        );
        assert.equal(entry.minifiedBytes, minified.byteLength);
        assert.equal(entry.minifiedGzipBytes, expectedGzipBytes);
      }

      const colorsBundled = await fs.readFile(
        path.join(tmpDir, "colors.css"),
        "utf8"
      );
      assert.match(colorsBundled, /@layer\s+theme\s*\{/);
      assert.match(colorsBundled, /--blue-500:\s*oklch\(/);
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });

  it("compiles all four CSS_ENTRY_POINTS with zero LightningCSS warnings", () => {
    const srcDir = path.dirname(fileURLToPath(import.meta.url));
    for (const entry of CSS_ENTRY_POINTS) {
      const filename = path.join(srcDir, entry.sourceFile);
      for (const minify of [false, true]) {
        const result = bundle({
          filename,
          targets: BASELINE_2024_TARGETS,
          minify,
          errorRecovery: false,
        });
        assert.deepEqual(
          result.warnings,
          [],
          `${entry.sourceFile} (minify=${minify}) emitted warnings`
        );
      }
    }
  });

  it("preserves Baseline 2024+ syntax when bundling via buildEntryPoint", async () => {
    const tmpDir = await fs.mkdtemp(
      path.join(os.tmpdir(), "no-more-css-bundle-")
    );
    try {
      await fs.writeFile(
        path.join(tmpDir, "fixture.css"),
        SAMPLE_BASELINE_CSS,
        "utf8"
      );
      const result = await buildEntryPoint(
        { name: "index", exportKey: ".", sourceFile: "fixture.css" },
        { srcDir: tmpDir, outDir: tmpDir }
      );
      for (const filePath of [result.outputPath, result.minifiedOutputPath]) {
        const output = await fs.readFile(filePath, "utf8");
        assert.match(output, /@layer\s+reset/);
        assert.match(output, /@layer\s+theme/);
        assert.match(output, /@layer\s+components/);
        assert.match(output, /light-dark\(/);
        assert.match(output, /color-mix\(\s*in oklch,/);
        assert.match(output, /:has\(/);
        assert.match(output, /&:has\(/);
        assert.match(output, /&\s*\.title/);
      }
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });

  it("prints a per-bundle raw and gzipped size summary when run directly as a CLI", async () => {
    const { stdout } = await execFileAsync(
      process.execPath,
      [path.join(SRC_DIR, "build-css.ts")],
      { cwd: ROOT_DIR }
    );

    const lines = stdout
      .trim()
      .split("\n")
      .filter((line) => line.length > 0);
    assert.equal(
      lines.length,
      CSS_ENTRY_POINTS.length,
      `expected one summary line per bundle, got:\n${stdout}`
    );

    for (const entry of CSS_ENTRY_POINTS) {
      const minified = await fs.readFile(
        path.join(ROOT_DIR, "dist", `${entry.name}.min.css`)
      );
      const rawKiB = (minified.byteLength / 1024).toFixed(2);
      const gzipKiB = (
        zlib.gzipSync(minified, { level: 9 }).byteLength / 1024
      ).toFixed(2);

      const matchingLine = lines.find((line) =>
        line.includes(`dist/${entry.name}.min.css`)
      );
      assert.ok(
        matchingLine,
        `expected CLI output to include dist/${entry.name}.min.css:\n${stdout}`
      );
      assert.match(
        matchingLine,
        new RegExp(`${rawKiB}\\s*KiB\\s+raw`),
        `expected raw KiB size (${rawKiB}) in: ${matchingLine}`
      );
      assert.match(
        matchingLine,
        new RegExp(`${gzipKiB}\\s*KiB\\s+gzip`),
        `expected gzip KiB size (${gzipKiB}) in: ${matchingLine}`
      );
    }
  });
});
