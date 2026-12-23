import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { CSS_ENTRY_POINTS } from "./build-css.ts";
import {
  assertNoAtProperty,
  assertNoHyphenlessCustomTags,
  assertNoImportant,
  assertNoUnlayeredRules,
  assertStylesheetContract,
  assertZeroJsRuntime,
} from "./stylesheet-contract.ts";
import type { PackageMetadataLike } from "./stylesheet-contract.ts";

const SRC_DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(SRC_DIR, "..");
const DIST_DIR = path.join(ROOT_DIR, "dist");

interface PackageJson extends PackageMetadataLike {
  style?: string;
  exports?: Record<string, string>;
  scripts?: Record<string, string>;
}

describe("package metadata and distribution contracts", () => {
  it("declares valid CSS-only exports and wires build:css into check", async () => {
    const raw = await fs.readFile(path.join(ROOT_DIR, "package.json"), "utf8");
    const pkg = JSON.parse(raw) as PackageJson;

    assert.equal(pkg.main, "./dist/index.min.css");
    assert.equal(pkg.style, "./dist/index.min.css");
    assert.ok(pkg.exports, "package.json must declare exports");
    const exportsMap: Record<string, string> = pkg.exports;

    for (const entry of CSS_ENTRY_POINTS) {
      const target = exportsMap[entry.exportKey];
      assert.equal(
        target,
        `./dist/${entry.name}.min.css`,
        `exports["${entry.exportKey}"] should point to ./dist/${entry.name}.min.css`
      );
      await fs.access(path.resolve(ROOT_DIR, target));
    }

    assert.equal(typeof pkg.scripts?.["build:css"], "string");
    assert.match(
      pkg.scripts?.check ?? "",
      /\bbuild:css\b/,
      "npm run check must run build:css"
    );

    assertZeroJsRuntime(pkg, DIST_DIR);
  });

  it("enforces stylesheet contracts on all 4 native source entry points", async () => {
    for (const entry of CSS_ENTRY_POINTS) {
      const css = await fs.readFile(
        path.join(SRC_DIR, entry.sourceFile),
        "utf8"
      );
      assertStylesheetContract(css, {
        label: `src/${entry.sourceFile}`,
        requireHeader: true,
      });
    }
  });

  it("enforces stylesheet contracts on all built dist bundles", async () => {
    for (const entry of CSS_ENTRY_POINTS) {
      for (const file of [`${entry.name}.css`, `${entry.name}.min.css`]) {
        const css = await fs.readFile(path.join(DIST_DIR, file), "utf8");
        assertStylesheetContract(css, {
          label: `dist/${file}`,
          requireHeader: false,
        });
      }
    }

    for (const file of ["colors.css", "colors.min.css"]) {
      const css = await fs.readFile(path.join(DIST_DIR, file), "utf8");
      assert.match(css, /@layer\s+theme\s*\{/);
      assert.match(css, /--blue-500:\s*oklch\(/);
    }
  });

  it("enforces module hygiene on all src/core and src/components CSS modules", async () => {
    const moduleDirs: Array<{ dir: string; required: boolean }> = [
      { dir: "core", required: true },
      { dir: "components", required: false },
    ];

    for (const { dir, required } of moduleDirs) {
      const fullDir = path.join(SRC_DIR, dir);
      if (!existsSync(fullDir)) {
        assert.equal(required, false, `src/${dir} directory must exist`);
        continue;
      }

      const entries = await fs.readdir(fullDir);
      const cssFiles = entries.filter((name) => name.endsWith(".css")).sort();
      if (required) {
        assert.ok(cssFiles.length > 0, `src/${dir} must contain CSS modules`);
      }

      for (const file of cssFiles) {
        const css = await fs.readFile(path.join(fullDir, file), "utf8");
        const label = `src/${dir}/${file}`;
        assertNoUnlayeredRules(css, label);
        assertNoImportant(css, label);
        assertNoHyphenlessCustomTags(css, label);
        assertNoAtProperty(css, label);
      }
    }
  });
});
