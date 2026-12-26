import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import { transform } from "lightningcss";

import {
  CANONICAL_LAYER_ORDER,
  assertCanonicalLayerHeader,
  assertNoDuplicateDeclarations,
  assertStylesheetContract,
} from "./stylesheet-contract.ts";
import { BASELINE_2024_TARGETS } from "./build-css.ts";
import {
  CANONICAL_LAYER_HEADER,
  formatLayoutRecipeCss,
  listLayoutNames,
  loadLayoutRecipeCss,
} from "../docs/src/lib/layout-recipes.ts";

const CURRENT_DIR = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(CURRENT_DIR, "..");
const recipesDir = path.join(repoRoot, "docs", "src", "layouts", "recipes");
const docsPagesDir = path.join(repoRoot, "docs", "src", "pages");
const distDir = path.join(repoRoot, "dist");

const REQUIRED_LAYOUTS = [
  "three-panel-workspace",
  "left-sidebar",
  "right-sidebar",
  "centered-prose-docs",
  "sticky-header-footer",
  "split-screen",
  "dashboard-bento-grid",
] as const;

describe("docs layer 3 layout copy-paste recipes", () => {
  it("lists at least 6 canonical Layout recipes from docs/src/layouts/recipes/", () => {
    const diskNames = readdirSync(recipesDir)
      .filter((f) => f.endsWith(".css"))
      .map((f) => f.replace(/\.css$/, ""))
      .toSorted();
    const helperNames = listLayoutNames();

    assert.deepEqual(helperNames, diskNames);
    assert.ok(
      helperNames.length >= 6,
      `expected at least 6 Layer 3 Layout recipes, found ${helperNames.length}`
    );

    for (const required of REQUIRED_LAYOUTS) {
      assert.ok(
        helperNames.includes(required),
        `missing required canonical Layout recipe "${required}"`
      );
    }
  });

  it("prepends the idempotent canonical @layer header without duplicating it", () => {
    const expectedHeader = `@layer ${CANONICAL_LAYER_ORDER.join(", ")};`;
    assert.equal(CANONICAL_LAYER_HEADER, expectedHeader);

    const once = formatLayoutRecipeCss("@layer layout { .demo {} }\n");
    assertCanonicalLayerHeader(once, "layout-single-prepend");
    assert.ok(once.startsWith(expectedHeader));

    const twice = formatLayoutRecipeCss(once);
    assert.equal(
      twice.split(expectedHeader).length - 1,
      1,
      "canonical header must appear exactly once"
    );
  });

  it("validates every Layout recipe contract, @layer layout wrapping, and Core token usage", () => {
    for (const name of listLayoutNames()) {
      const raw = readFileSync(path.join(recipesDir, `${name}.css`), "utf8");
      const recipe = loadLayoutRecipeCss(name);

      assertStylesheetContract(recipe, {
        label: `layout-recipe:${name}`,
        requireHeader: true,
      });
      assertNoDuplicateDeclarations(
        raw,
        `docs/src/layouts/recipes/${name}.css`
      );

      assert.ok(
        recipe.includes(raw.trim()),
        `recipe for ${name} must include the unmodified source from docs/src/layouts/recipes/${name}.css`
      );

      const layerBlocks: string[] = [];
      transform({
        filename: `layout-recipe:${name}`,
        code: Buffer.from(recipe),
        targets: BASELINE_2024_TARGETS,
        visitor: {
          Rule: {
            "layer-block"(rule) {
              if (rule.value.name) {
                layerBlocks.push(rule.value.name.join("."));
              }
            },
          },
        },
      });
      assert.ok(
        layerBlocks.includes("layout"),
        `layout recipe "${name}" must wrap its rules in @layer layout`
      );
      const unexpectedLayers = layerBlocks.filter(
        (layer) => layer !== "layout"
      );
      assert.deepEqual(
        unexpectedLayers,
        [],
        `layout recipe "${name}" must only define rules in @layer layout, found: ${JSON.stringify(unexpectedLayers)}`
      );

      assert.match(
        recipe,
        /var\(--(space|surface|background|border-color|radius|text)-/,
        `layout recipe "${name}" must rely on Core theme tokens`
      );
    }
  });

  it("never bundles Layer 3 Layouts into src/ or dist/ npm distribution entry points", () => {
    const srcEntries = readdirSync(path.join(repoRoot, "src"), {
      recursive: true,
    }).map((entry) => String(entry));
    assert.ok(
      !srcEntries.some((entry) => entry.startsWith("layouts/")),
      "src/ must not contain a Layer 3 layouts/ directory"
    );

    if (existsSync(distDir)) {
      const distCssFiles = readdirSync(distDir, { recursive: true })
        .map((entry) => String(entry))
        .filter((entry) => entry.endsWith(".css"));

      for (const file of distCssFiles) {
        const content = readFileSync(path.join(distDir, file), "utf8");
        assert.doesNotMatch(
          content,
          /\.layout-(three-panel|left-sidebar|right-sidebar|centered-prose|sticky-shell|split-screen|bento)/,
          `dist/${file} must not bundle Layer 3 Layout recipes`
        );
      }
    }
  });

  it("publishes the Layouts catalog page with semantic landmarks, Core token docs, and nav link", () => {
    const layoutsPagePath = path.join(docsPagesDir, "layouts.astro");
    assert.ok(
      existsSync(layoutsPagePath),
      "docs/src/pages/layouts.astro must exist"
    );

    const layoutsPage = readFileSync(layoutsPagePath, "utf8");
    assert.match(layoutsPage, /loadLayoutRecipeCss/);
    assert.match(
      layoutsPage,
      /@layer reset, theme, base, layout, components, utilities;/
    );
    assert.match(layoutsPage, /Core\s+theme\s+tokens/i);
    assert.match(layoutsPage, /copy-paste/i);

    for (const landmark of ["<header", "<nav", "<main", "<aside", "<footer"]) {
      assert.ok(
        layoutsPage.includes(landmark),
        `docs/src/pages/layouts.astro must demonstrate semantic landmark ${landmark}>`
      );
    }

    for (const name of REQUIRED_LAYOUTS) {
      assert.ok(
        layoutsPage.includes(name),
        `docs/src/pages/layouts.astro must include recipe "${name}"`
      );
    }

    const navLayout = readFileSync(
      path.join(repoRoot, "docs", "src", "layouts", "Layout.astro"),
      "utf8"
    );
    assert.match(
      navLayout,
      /\/layouts\b/,
      "docs/src/layouts/Layout.astro must link to the /layouts catalog page"
    );
  });
});
