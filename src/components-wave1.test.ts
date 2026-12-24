import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { buildAllCss } from "./build-css.ts";
import {
  assertNoAtProperty,
  assertNoHyphenlessCustomTags,
  assertNoImportant,
  assertNoUnlayeredRules,
  assertStylesheetContract,
} from "./stylesheet-contract.ts";

const SRC_DIR = path.dirname(fileURLToPath(import.meta.url));
const COMPONENTS_DIR = path.join(SRC_DIR, "components");

const WAVE_1_MODULES = [
  "card.css",
  "alert.css",
  "badge.css",
  "switch.css",
  "navbar.css",
] as const;

let tmpOutDir = "";
let componentsCss = "";
let indexCss = "";
let componentsLayer = "";

function sliceBalancedBlock(css: string, openIndex: number): string {
  let depth = 1;
  let cursor = openIndex + 1;
  while (cursor < css.length && depth > 0) {
    if (css[cursor] === "{") depth += 1;
    else if (css[cursor] === "}") depth -= 1;
    cursor += 1;
  }

  return css.slice(openIndex + 1, cursor - 1);
}

function extractLayerBlocks(css: string, layerName: string): string {
  const blocks: string[] = [];
  const headerPattern = new RegExp(`@layer\\s+${layerName}\\s*\\{`, "g");
  let match: RegExpExecArray | null;

  while ((match = headerPattern.exec(css)) !== null) {
    const openIndex = match.index + match[0].length - 1;
    blocks.push(sliceBalancedBlock(css, openIndex));
  }

  return blocks.join("\n");
}

function assertPrivateVarsOnly(css: string, label: string): void {
  const customPropDefs = css.match(/--[a-zA-Z0-9_-]+\s*:/g) ?? [];
  for (const def of customPropDefs) {
    const name = def.slice(0, -1).trim();
    assert.ok(
      name.startsWith("--_"),
      `${label} must use --_* prefix for component-local custom properties, found "${name}"`
    );
  }
}

before(async () => {
  tmpOutDir = await fs.mkdtemp(
    path.join(os.tmpdir(), "no-more-css-components-wave1-")
  );
  await buildAllCss({ outDir: tmpOutDir });

  [componentsCss, indexCss] = await Promise.all([
    fs.readFile(path.join(tmpOutDir, "components.css"), "utf8"),
    fs.readFile(path.join(tmpOutDir, "index.css"), "utf8"),
  ]);

  componentsLayer = extractLayerBlocks(componentsCss, "components");
});

after(async () => {
  if (tmpOutDir) {
    await fs.rm(tmpOutDir, { recursive: true, force: true });
  }
});

describe("Components wave 1 — Card (.card)", () => {
  it("provides src/components/card.css wrapped in @layer components with clean contracts", async () => {
    const source = await fs.readFile(
      path.join(COMPONENTS_DIR, "card.css"),
      "utf8"
    );
    assertNoUnlayeredRules(source, "src/components/card.css");
    assertNoImportant(source, "src/components/card.css");
    assertNoHyphenlessCustomTags(source, "src/components/card.css");
    assertNoAtProperty(source, "src/components/card.css");
    assertPrivateVarsOnly(source, "src/components/card.css");

    assert.doesNotMatch(
      source,
      /--tw-/,
      "card.css must not contain leftover Tailwind variables"
    );
    assert.doesNotMatch(
      source,
      /--rounded-box/,
      "card.css must use Core --radius-* tokens instead of --rounded-box"
    );
    assert.match(source, /\.card\b/, "card.css must target .card");
    assert.match(source, /padding\s*:/, "card.css must be padded by default");
    assert.match(
      source,
      /var\(--background-color,\s*var\(--surface\)\)/,
      "card.css must consume Core semantic intent context variables"
    );
    assert.match(
      source,
      /var\(--foreground-color,\s*var\(--surface-content\)\)/,
      "card.css must consume Core foreground intent context variable"
    );
    assert.match(
      source,
      />\s*header\b/,
      "card.css must style direct header children cleanly"
    );
    assert.match(
      source,
      />\s*footer\b/,
      "card.css must style direct footer children cleanly"
    );
    assert.match(
      source,
      /margin-inline\s*:\s*calc\(var\(--_card-padding\)\s*\*\s*-1\)/,
      "card.css must support full-bleed media via negative inline margins"
    );
    assert.match(
      source,
      /@media\s*\(forced-colors:\s*active\)/,
      "card.css must include forced-colors support"
    );
    assert.match(
      componentsLayer,
      /\.card\b/,
      "dist/components.css @layer components must include .card"
    );
    assert.match(indexCss, /\.card\b/, "dist/index.css must bundle .card");
    assertStylesheetContract(componentsCss, {
      label: "dist/components.css",
      requireHeader: false,
    });
  });
});

describe('Components wave 1 — Alert ([role="alert"])', () => {
  it("provides src/components/alert.css wrapped in @layer components with clean contracts", async () => {
    const source = await fs.readFile(
      path.join(COMPONENTS_DIR, "alert.css"),
      "utf8"
    );
    assertNoUnlayeredRules(source, "src/components/alert.css");
    assertNoImportant(source, "src/components/alert.css");
    assertNoHyphenlessCustomTags(source, "src/components/alert.css");
    assertNoAtProperty(source, "src/components/alert.css");
    assertPrivateVarsOnly(source, "src/components/alert.css");

    assert.match(
      source,
      /\[role="alert"\]/,
      'alert.css must target [role="alert"]'
    );
    assert.doesNotMatch(
      source,
      /\.alert-(primary|secondary|success|danger|warning|info|error)\b/,
      "alert.css must not multiply component-specific color classes"
    );
    assert.match(
      source,
      /var\(--background-color,\s*var\(--surface\)\)/,
      "alert.css must consume Core semantic intent background context"
    );
    assert.match(
      source,
      /var\(--foreground-color,\s*var\(--surface-content\)\)/,
      "alert.css must consume Core semantic intent foreground context"
    );
    assert.match(
      source,
      /@media\s*\(forced-colors:\s*active\)/,
      "alert.css must include forced-colors support"
    );
    assert.match(
      componentsLayer,
      /\[role=alert\]|\[role="alert"\]/,
      'dist/components.css @layer components must include [role="alert"]'
    );
    assert.match(
      indexCss,
      /\[role=alert\]|\[role="alert"\]/,
      'dist/index.css must bundle [role="alert"]'
    );
  });
});

describe("Components wave 1 — Badge (.badge)", () => {
  it("provides src/components/badge.css wrapped in @layer components with clean contracts", async () => {
    const source = await fs.readFile(
      path.join(COMPONENTS_DIR, "badge.css"),
      "utf8"
    );
    assertNoUnlayeredRules(source, "src/components/badge.css");
    assertNoImportant(source, "src/components/badge.css");
    assertNoHyphenlessCustomTags(source, "src/components/badge.css");
    assertNoAtProperty(source, "src/components/badge.css");
    assertPrivateVarsOnly(source, "src/components/badge.css");

    assert.match(source, /\.badge\b/, "badge.css must target .badge");
    assert.doesNotMatch(
      source,
      /\.badge-(primary|secondary|success|danger|warning|info|error)\b/,
      "badge.css must not multiply component-specific color classes"
    );
    assert.match(
      source,
      /var\(--background-color,\s*var\(--surface\)\)/,
      "badge.css must consume Core semantic intent background context"
    );
    assert.match(
      source,
      /var\(--foreground-color,\s*var\(--surface-content\)\)/,
      "badge.css must consume Core semantic intent foreground context"
    );
    assert.match(
      source,
      /@media\s*\(forced-colors:\s*active\)/,
      "badge.css must include forced-colors support"
    );
    assert.match(
      componentsLayer,
      /\.badge\b/,
      "dist/components.css @layer components must include .badge"
    );
    assert.match(indexCss, /\.badge\b/, "dist/index.css must bundle .badge");
  });
});

describe('Components wave 1 — Switch (input[type="checkbox"][role="switch"])', () => {
  it("provides src/components/switch.css wrapped in @layer components with clean contracts", async () => {
    const source = await fs.readFile(
      path.join(COMPONENTS_DIR, "switch.css"),
      "utf8"
    );
    assertNoUnlayeredRules(source, "src/components/switch.css");
    assertNoImportant(source, "src/components/switch.css");
    assertNoHyphenlessCustomTags(source, "src/components/switch.css");
    assertNoAtProperty(source, "src/components/switch.css");
    assertPrivateVarsOnly(source, "src/components/switch.css");

    assert.match(
      source,
      /input\[type="checkbox"\]\[role="switch"\]/,
      'switch.css must target input[type="checkbox"][role="switch"]'
    );
    assert.doesNotMatch(
      source,
      /var\(--transition\)/,
      "switch.css must use --transition-duration instead of legacy --transition"
    );
    assert.doesNotMatch(
      source,
      /var\(--fg\)|var\(--bg\)/,
      "switch.css must use Core semantic intent tokens instead of legacy --fg/--bg"
    );
    assert.match(
      source,
      /var\(--background-color,\s*var\(--primary\)\)/,
      "switch.css checked track must consume Core semantic intent background context"
    );
    assert.match(
      source,
      /var\(--foreground-color,\s*var\(--primary-content\)\)/,
      "switch.css checked thumb must consume Core semantic intent foreground context"
    );
    assert.match(
      source,
      /:focus-visible/,
      "switch.css must provide explicit :focus-visible styling"
    );
    assert.match(
      source,
      /@media\s*\(forced-colors:\s*active\)/,
      "switch.css must include forced-colors support"
    );
    assert.match(
      componentsLayer,
      /\[type=checkbox\]\[role=switch\]|\[type="checkbox"\]\[role="switch"\]/,
      "dist/components.css @layer components must include switch selector"
    );
    assert.match(
      indexCss,
      /\[type=checkbox\]\[role=switch\]|\[type="checkbox"\]\[role="switch"\]/,
      "dist/index.css must bundle switch selector"
    );
  });
});

describe("Components wave 1 — Navbar (.navbar)", () => {
  it("provides src/components/navbar.css wrapped in @layer components with clean contracts", async () => {
    const source = await fs.readFile(
      path.join(COMPONENTS_DIR, "navbar.css"),
      "utf8"
    );
    assertNoUnlayeredRules(source, "src/components/navbar.css");
    assertNoImportant(source, "src/components/navbar.css");
    assertNoHyphenlessCustomTags(source, "src/components/navbar.css");
    assertNoAtProperty(source, "src/components/navbar.css");
    assertPrivateVarsOnly(source, "src/components/navbar.css");

    assert.match(source, /\.navbar\b/, "navbar.css must target .navbar");
    assert.doesNotMatch(
      source,
      /var\(--nav-|var\(--header-color\)|var\(--dim-/,
      "navbar.css must not use legacy --nav-*, --header-color, or --dim-* tokens"
    );
    assert.match(
      source,
      /var\(--background-color,\s*var\(--background\)\)/,
      "navbar.css must consume Core semantic intent background context"
    );
    assert.match(
      source,
      /var\(--foreground-color,\s*var\(--background-content\)\)/,
      "navbar.css must consume Core semantic intent foreground context"
    );
    assert.match(
      source,
      /:focus-visible/,
      "navbar.css must provide explicit :focus-visible styling"
    );
    assert.match(
      source,
      /@media\s*\(forced-colors:\s*active\)/,
      "navbar.css must include forced-colors support"
    );
    assert.match(
      componentsLayer,
      /\.navbar\b/,
      "dist/components.css @layer components must include .navbar"
    );
    assert.match(indexCss, /\.navbar\b/, "dist/index.css must bundle .navbar");
  });
});

export { WAVE_1_MODULES };
