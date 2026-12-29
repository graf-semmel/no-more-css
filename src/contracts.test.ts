import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import zlib from "node:zlib";
import { CSS_ENTRY_POINTS } from "./build-css.ts";
import {
  assertNoAtProperty,
  assertNoDuplicateDeclarations,
  assertNoHyphenlessCustomTags,
  assertNoImportant,
  assertNoUnlayeredRules,
  assertStylesheetContract,
  assertZeroJsRuntime,
  collectClassNames,
} from "./stylesheet-contract.ts";
import type { PackageMetadataLike } from "./stylesheet-contract.ts";

const SRC_DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(SRC_DIR, "..");
const DIST_DIR = path.join(ROOT_DIR, "dist");
const CORE_MAX_GZIP_BYTES = 10 * 1024;

interface PackageJson extends PackageMetadataLike {
  style?: string;
  exports?: Record<string, string>;
  scripts?: Record<string, string>;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
  optionalDependencies?: Record<string, string>;
}

const SKIP_DIRS = new Set(["node_modules", ".git", ".worktrees", "dist"]);

async function collectFilesByExtension(
  dir: string,
  extension: string
): Promise<string[]> {
  const matches: string[] = [];
  const entries = await fs.readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) {
        continue;
      }
      matches.push(
        ...(await collectFilesByExtension(
          path.join(dir, entry.name),
          extension
        ))
      );
    } else if (entry.isFile() && entry.name.endsWith(extension)) {
      matches.push(path.relative(ROOT_DIR, path.join(dir, entry.name)));
    }
  }
  return matches.toSorted();
}

describe("package metadata and distribution contracts", () => {
  it("declares valid CSS-only exports and wires build:css and lint:css into check", async () => {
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

    assert.equal(typeof pkg.scripts?.["lint:css"], "string");
    assert.match(
      pkg.scripts?.check ?? "",
      /\blint:css\b/,
      "npm run check must run lint:css"
    );

    assert.match(
      pkg.scripts?.["test:browsers"] ?? "",
      /scripts\/inspect-section\.test\.ts/,
      "npm run test:browsers must cover scripts/inspect-section.test.ts"
    );

    assert.equal(
      pkg.scripts?.["hooks:install"],
      "git config core.hooksPath .githooks"
    );
    assert.match(
      pkg.scripts?.setup ?? "",
      /\bhooks:install\b/,
      "npm run setup must wire hooks:install"
    );
    assert.match(
      pkg.scripts?.["lint:scripts"] ?? "",
      /\.githooks\/\*/,
      "npm run lint:scripts must lint .githooks/*"
    );

    const preCommitPath = path.join(ROOT_DIR, ".githooks", "pre-commit");
    const preCommitStat = await fs.stat(preCommitPath);
    assert.ok(
      (preCommitStat.mode & 0o111) !== 0,
      ".githooks/pre-commit must be executable"
    );
    const preCommitSource = await fs.readFile(preCommitPath, "utf8");
    for (const checkName of [
      "typecheck",
      "lint:js",
      "lint:css",
      "lint:scripts",
      "format:check",
    ]) {
      assert.match(
        preCommitSource,
        new RegExp(`\\bnpm run ${checkName}\\b`),
        `.githooks/pre-commit must run npm run ${checkName}`
      );
    }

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

  it("keeps minified Core within the 10 KiB gzip sanity ceiling", async () => {
    const minifiedCore = await fs.readFile(path.join(DIST_DIR, "core.min.css"));
    const gzipBytes = zlib.gzipSync(minifiedCore, { level: 9 }).byteLength;

    assert.ok(
      gzipBytes <= CORE_MAX_GZIP_BYTES,
      `dist/core.min.css gzipped size (${gzipBytes} B / ${(gzipBytes / 1024).toFixed(2)} KiB) exceeds ${CORE_MAX_GZIP_BYTES} B (10 KiB) ceiling`
    );
  });

  it("enforces module hygiene on all src/core and src/components CSS modules", async () => {
    const moduleDirs: Array<{ dir: string; required: boolean }> = [
      { dir: "core", required: true },
      { dir: "components", required: true },
    ];

    for (const { dir, required } of moduleDirs) {
      const fullDir = path.join(SRC_DIR, dir);
      if (!existsSync(fullDir)) {
        assert.equal(required, false, `src/${dir} directory must exist`);
        continue;
      }

      const entries = await fs.readdir(fullDir);
      const cssFiles = entries
        .filter((name) => name.endsWith(".css"))
        .toSorted();
      if (required) {
        assert.ok(cssFiles.length > 0, `src/${dir} must contain CSS modules`);
      }

      for (const file of cssFiles) {
        const css = await fs.readFile(path.join(fullDir, file), "utf8");
        const label = `src/${dir}/${file}`;
        assertNoUnlayeredRules(css, label);
        assertNoImportant(css, label);
        assertNoDuplicateDeclarations(css, label);
        assertNoHyphenlessCustomTags(css, label);
        assertNoAtProperty(css, label);
      }
    }
  });

  it("enforces AST-based CSS hygiene on non-recipe documentation stylesheets", async () => {
    const docsSrcDir = path.join(ROOT_DIR, "docs", "src");
    const recipesPrefix =
      path.join("docs", "src", "layouts", "recipes") + path.sep;
    const cssFiles = (await collectFilesByExtension(docsSrcDir, ".css")).filter(
      (relPath) => !relPath.startsWith(recipesPrefix)
    );

    assert.ok(
      cssFiles.length > 0,
      "expected non-recipe documentation stylesheets under docs/src/"
    );

    for (const relPath of cssFiles) {
      const css = await fs.readFile(path.join(ROOT_DIR, relPath), "utf8");
      assertNoImportant(css, relPath);
      assertNoDuplicateDeclarations(css, relPath);
      assertNoHyphenlessCustomTags(css, relPath);
      assertNoAtProperty(css, relPath);
    }
  });

  it("contains zero .scss files anywhere in the repository", async () => {
    const scssFiles = await collectFilesByExtension(ROOT_DIR, ".scss");
    assert.deepEqual(
      scssFiles,
      [],
      `Expected zero .scss files, found: ${scssFiles.join(", ")}`
    );
  });

  it("keeps only the 4 native CSS entry points at the top level of src/", async () => {
    const expected = new Set<string>(
      CSS_ENTRY_POINTS.map((entry) => entry.sourceFile)
    );
    const entries = await fs.readdir(SRC_DIR, { withFileTypes: true });
    const unexpected = entries
      .filter(
        (entry) =>
          entry.isFile() &&
          entry.name.endsWith(".css") &&
          !expected.has(entry.name)
      )
      .map((entry) => entry.name)
      .toSorted();

    assert.deepEqual(
      unexpected,
      [],
      `Unexpected top-level CSS files in src/: ${unexpected.join(", ")}`
    );
  });

  it("declares zero sass dependencies or Sass build scripts in root and docs manifests", async () => {
    const manifests = ["package.json", "docs/package.json"];
    const depFields = [
      "dependencies",
      "devDependencies",
      "peerDependencies",
      "optionalDependencies",
    ] as const;

    for (const relPath of manifests) {
      const raw = await fs.readFile(path.join(ROOT_DIR, relPath), "utf8");
      const pkg = JSON.parse(raw) as PackageJson;

      for (const field of depFields) {
        const deps = pkg[field];
        if (!deps) continue;
        assert.equal(
          "sass" in deps,
          false,
          `${relPath} must not declare "sass" in ${field}`
        );
      }

      for (const [scriptName, cmd] of Object.entries(pkg.scripts ?? {})) {
        assert.equal(
          scriptName.includes("scss") || /\bsass\b/.test(cmd),
          false,
          `${relPath} script "${scriptName}" must not reference Sass (${cmd})`
        );
      }
    }
  });

  it("prevents @layer base modules from shadowing @layer utilities classes", async () => {
    const utilitiesCss = await fs.readFile(
      path.join(SRC_DIR, "core", "utilities.css"),
      "utf8"
    );
    const utilityClasses = collectClassNames(
      utilitiesCss,
      "src/core/utilities.css"
    );
    const baseModules = [
      "a11y.css",
      "elements.css",
      "forms.css",
      "landmarks.css",
      "primitives.css",
      "typography.css",
    ];
    const collisions: string[] = [];

    for (const file of baseModules) {
      const css = await fs.readFile(path.join(SRC_DIR, "core", file), "utf8");
      const baseClasses = collectClassNames(css, `src/core/${file}`);
      for (const className of baseClasses) {
        if (utilityClasses.has(className)) {
          collisions.push(`src/core/${file}: .${className}`);
        }
      }
    }

    assert.deepEqual(
      collisions,
      [],
      `Core @layer base modules must not shadow @layer utilities classes: ${collisions.join(", ")}`
    );
  });

  it("consumes --background-color semantic intent token in every Layer 2 Component", async () => {
    const componentsDir = path.join(SRC_DIR, "components");
    const entries = await fs.readdir(componentsDir);
    const cssFiles = entries.filter((name) => name.endsWith(".css")).toSorted();
    const missing: string[] = [];

    for (const file of cssFiles) {
      const css = await fs.readFile(path.join(componentsDir, file), "utf8");
      if (!css.includes("--background-color")) {
        missing.push(`src/components/${file}`);
      }
    }

    assert.deepEqual(
      missing,
      [],
      `Every Component module must reference --background-color: ${missing.join(", ")}`
    );
  });
});
