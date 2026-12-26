import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import {
  CANONICAL_LAYER_ORDER,
  assertCanonicalLayerHeader,
  assertStylesheetContract,
} from "./stylesheet-contract.ts";
import {
  CANONICAL_LAYER_HEADER,
  formatComponentRecipeCss,
  listComponentNames,
  loadComponentRecipeCss,
} from "../docs/src/lib/component-recipes.ts";

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(currentDir, "..");
const docsSrcDir = path.join(repoRoot, "docs", "src");
const componentsDir = path.join(repoRoot, "src", "components");

function walkFiles(dir: string): string[] {
  const entries = readdirSync(dir);
  const files: string[] = [];
  for (const entry of entries) {
    const fullPath = path.join(dir, entry);
    if (statSync(fullPath).isDirectory()) {
      files.push(...walkFiles(fullPath));
    } else if (/\.(astro|css|ts|mjs|js)$/.test(entry)) {
      files.push(fullPath);
    }
  }
  return files;
}

describe("docs component copy-paste recipes (single source of truth)", () => {
  it("lists every Component module in src/components/", () => {
    const diskNames = readdirSync(componentsDir)
      .filter((f) => f.endsWith(".css"))
      .map((f) => f.replace(/\.css$/, ""))
      .toSorted();
    const helperNames = listComponentNames();
    assert.deepEqual(helperNames, diskNames);
    assert.ok(helperNames.length >= 5, "expected at least 5 v1 Components");
  });

  it("prepends the idempotent canonical @layer header without duplicating it", () => {
    const expectedHeader = `@layer ${CANONICAL_LAYER_ORDER.join(", ")};`;
    assert.equal(CANONICAL_LAYER_HEADER, expectedHeader);

    const once = formatComponentRecipeCss("@layer components { .x {} }\n");
    assertCanonicalLayerHeader(once, "single-prepend");
    assert.ok(once.startsWith(expectedHeader));

    const twice = formatComponentRecipeCss(once);
    assert.equal(
      twice.split(expectedHeader).length - 1,
      1,
      "canonical header must appear exactly once"
    );
  });

  it("serves every Component CSS recipe directly from disk with the canonical @layer header", () => {
    for (const name of listComponentNames()) {
      const raw = readFileSync(path.join(componentsDir, `${name}.css`), "utf8");
      const recipe = loadComponentRecipeCss(name);

      assertStylesheetContract(recipe, {
        label: `recipe:${name}`,
        requireHeader: true,
      });
      assert.ok(
        recipe.includes(raw.trim()),
        `recipe for ${name} must include the unmodified source from src/components/${name}.css`
      );
    }
  });
});

describe("docs/src migration contract", () => {
  const docsFiles = walkFiles(docsSrcDir);

  it("has zero .scss or legacy flat @acss/*.css imports in docs/src/", () => {
    const allowedAcssEntries = new Set([
      "@acss/index.css",
      "@acss/core.css",
      "@acss/components.css",
      "@acss/colors.css",
    ]);

    for (const file of docsFiles) {
      const rel = path.relative(repoRoot, file);
      const content = readFileSync(file, "utf8");

      assert.doesNotMatch(
        content,
        /\.scss["']/,
        `${rel} must not import legacy .scss files`
      );

      for (const match of content.matchAll(/@acss\/[^"'\s]+/g)) {
        assert.ok(
          allowedAcssEntries.has(match[0]),
          `${rel} imports disallowed legacy path "${match[0]}"`
        );
      }
    }
  });

  it("has zero hyphen-less custom layout/component tags in docs/src/", () => {
    const forbiddenTagPattern =
      /<\/?(row|column|inline-row|inline-column|card|badge)(?=[\s>/])/;
    const forbiddenCssTagPattern =
      /(?:^|[\s,{>+~])(row|column|inline-row|inline-column|card|badge)(?=[\s,{>+~:])/m;

    for (const file of docsFiles) {
      const rel = path.relative(repoRoot, file);
      const content = readFileSync(file, "utf8");

      if (file.endsWith(".astro")) {
        assert.doesNotMatch(
          content,
          forbiddenTagPattern,
          `${rel} contains a hyphen-less custom HTML tag`
        );
      }
      if (file.endsWith(".css")) {
        assert.doesNotMatch(
          content,
          forbiddenCssTagPattern,
          `${rel} contains a hyphen-less custom tag selector`
        );
      }
    }
  });

  it("has zero radio-inside-tab hacks or label[aria-errormessage] hacks", () => {
    for (const file of docsFiles) {
      const rel = path.relative(repoRoot, file);
      const content = readFileSync(file, "utf8");

      assert.doesNotMatch(
        content,
        /<label[^>]*role=["']tab["']/,
        `${rel} must not use <label role="tab"> with hidden radio inputs`
      );
      assert.doesNotMatch(
        content,
        /<label[^>]*aria-errormessage=/,
        `${rel} must not use invalid label[aria-errormessage]`
      );
    }
  });

  it("has zero removed legacy tokens (--dim-*, --border-radius, --font-4xl, bare --foreground)", () => {
    for (const file of docsFiles) {
      const rel = path.relative(repoRoot, file);
      const content = readFileSync(file, "utf8");

      assert.doesNotMatch(
        content,
        /var\(--dim-\d+\)/,
        `${rel} must replace legacy --dim-* with --space-*`
      );
      assert.doesNotMatch(
        content,
        /var\(--border-radius\)/,
        `${rel} must replace legacy --border-radius with --radius`
      );
      assert.doesNotMatch(
        content,
        /var\(--font-4xl\)/,
        `${rel} must replace legacy --font-4xl with --text-2xl or fluid clamp()`
      );
      assert.doesNotMatch(
        content,
        /var\(--foreground\)/,
        `${rel} must replace legacy --foreground with --background-content or --foreground-color`
      );
    }
  });

  it("documents Components from disk with Core token dependency and override guidance", () => {
    const componentsPage = path.join(docsSrcDir, "pages", "components.astro");
    const content = readFileSync(componentsPage, "utf8");

    assert.match(content, /loadComponentRecipeCss/);
    assert.match(
      content,
      /@layer reset, theme, base, layout, components, utilities;/
    );
    assert.match(content, /unlayered/i);
    assert.match(content, /full ownership/i);
    assert.match(content, /Core\s+theme\s+tokens/i);
  });
});
