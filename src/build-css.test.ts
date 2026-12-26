import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { bundle } from "lightningcss";
import {
  assertNoWarnings,
  BASELINE_2024_TARGETS,
  buildAllCss,
  buildEntryPoint,
  bundleCssString,
  CSS_ENTRY_POINTS,
} from "./build-css.ts";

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
        const bundled = await fs.readFile(entry.outputPath, "utf8");
        const minified = await fs.readFile(entry.minifiedOutputPath, "utf8");

        assert.ok(bundled.length > 0, `${entry.name}.css should not be empty`);
        assert.ok(
          minified.length > 0,
          `${entry.name}.min.css should not be empty`
        );
        assert.ok(
          minified.length <= bundled.length,
          `${entry.name}.min.css should not be larger than ${entry.name}.css`
        );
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
});
