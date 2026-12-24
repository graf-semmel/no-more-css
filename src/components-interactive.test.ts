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

let tmpOutDir = "";
let componentsCss = "";
let componentsMinCss = "";
let indexCss = "";
let indexMinCss = "";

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

function stripCssComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, "");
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

before(async () => {
  tmpOutDir = await fs.mkdtemp(
    path.join(os.tmpdir(), "no-more-css-components-interactive-")
  );
  await buildAllCss({ outDir: tmpOutDir });

  [componentsCss, componentsMinCss, indexCss, indexMinCss] = await Promise.all([
    fs.readFile(path.join(tmpOutDir, "components.css"), "utf8"),
    fs.readFile(path.join(tmpOutDir, "components.min.css"), "utf8"),
    fs.readFile(path.join(tmpOutDir, "index.css"), "utf8"),
    fs.readFile(path.join(tmpOutDir, "index.min.css"), "utf8"),
  ]);
});

after(async () => {
  if (tmpOutDir) {
    await fs.rm(tmpOutDir, { recursive: true, force: true });
  }
});

describe("Components @layer components — Drawer", () => {
  it("styles native [popover] and <dialog> drawers in Top Layer with zero checkbox or bare aside hacks", async () => {
    const source = await fs.readFile(
      path.join(COMPONENTS_DIR, "drawer.css"),
      "utf8"
    );

    // Module hygiene
    assertNoUnlayeredRules(source, "src/components/drawer.css");
    assertNoImportant(source, "src/components/drawer.css");
    assertNoHyphenlessCustomTags(source, "src/components/drawer.css");
    assertNoAtProperty(source, "src/components/drawer.css");

    // Must live inside @layer components and expose private --_* variables
    const layer = extractLayerBlocks(source, "components");
    assert.ok(
      layer.length > 0,
      "drawer.css must wrap rules in @layer components"
    );
    assert.match(layer, /\[popover\]/);
    assert.match(layer, /dialog/);
    assert.match(layer, /\.drawer/);
    assert.match(layer, /--_drawer-/);

    // Semantic intent composition: honors --background-color / --foreground-color overrides
    assert.match(
      layer,
      /--_drawer-bg:\s*var\(--background-color,\s*var\(--background\)\)/
    );
    assert.match(
      layer,
      /--_drawer-fg:\s*var\(--foreground-color,\s*var\(--background-content\)\)/
    );

    // Closed-state safety: open states match :popover-open and [open]
    assert.match(layer, /:popover-open/);
    assert.match(layer, /\[open\]/);

    // Reduced-motion-gated transitions via --transition-duration
    assert.match(layer, /var\(--transition-duration\)/);

    // Backdrop, end-side placement, focus-visible, and forced-colors
    assert.match(layer, /::backdrop/);
    assert.match(layer, /\.end\b/);
    assert.match(layer, /:focus-visible/);
    assert.match(layer, /var\(--focus-ring\)/);
    assert.match(layer, /forced-colors:\s*active/);

    // Zero z-index wars, zero hidden checkbox hacks, zero bare <aside> hijacking
    const strippedLayer = stripCssComments(layer);
    assert.doesNotMatch(strippedLayer, /\bz-index\s*:/);
    assert.doesNotMatch(strippedLayer, /input\[type=["']checkbox["']\]/);
    assert.doesNotMatch(strippedLayer, /(^|[},])\s*aside\s*\{/m);

    // Bundled into components and default index outputs
    const builtComponents = extractLayerBlocks(componentsCss, "components");
    assert.match(builtComponents, /\.drawer/);
    assert.match(componentsMinCss, /\.drawer/);
    assert.match(extractLayerBlocks(indexCss, "components"), /\.drawer/);
    assert.match(indexMinCss, /\.drawer/);
  });
});

describe("Components @layer components — Tabs", () => {
  it("styles standard ARIA tablist, tab[aria-selected], and tabpanel with zero radio or nth-of-type hacks", async () => {
    const source = await fs.readFile(
      path.join(COMPONENTS_DIR, "tabs.css"),
      "utf8"
    );

    // Module hygiene
    assertNoUnlayeredRules(source, "src/components/tabs.css");
    assertNoImportant(source, "src/components/tabs.css");
    assertNoHyphenlessCustomTags(source, "src/components/tabs.css");
    assertNoAtProperty(source, "src/components/tabs.css");

    // Must live inside @layer components and expose private --_* variables
    const layer = extractLayerBlocks(source, "components");
    assert.ok(
      layer.length > 0,
      "tabs.css must wrap rules in @layer components"
    );
    assert.match(layer, /\[role=["']tablist["']\]/);
    assert.match(layer, /\[role=["']tab["']\]/);
    assert.match(layer, /\[aria-selected=["']true["']\]/);
    assert.match(layer, /\[role=["']tabpanel["']\]/);
    assert.match(layer, /--_tab-/);

    // Consumes Core semantic intent context variables without redundant fallbacks
    assert.match(layer, /var\(--background-color,\s*var\(--primary\)\)/);
    assert.doesNotMatch(
      layer,
      /var\(--background-color,\s*var\(--_tab-accent\)\)/
    );
    assert.doesNotMatch(
      layer,
      /var\(--_tab-muted,\s*var\(--background-content-muted\)\)/
    );

    // Supports vertical orientation, hidden panels, reduced motion, focus-visible, and forced-colors
    assert.match(layer, /\[aria-orientation=["']vertical["']\]/);
    assert.match(layer, /\[hidden\]/);
    assert.match(layer, /var\(--transition-duration\)/);
    assert.match(layer, /:focus-visible/);
    assert.match(layer, /var\(--focus-ring\)/);
    assert.match(layer, /forced-colors:\s*active/);

    // Zero ARIA-invalid radio-inside-tab and zero hardcoded :nth-of-type() panel coupling
    const strippedLayer = stripCssComments(layer);
    assert.doesNotMatch(strippedLayer, /input\[type=["']radio["']\]/);
    assert.doesNotMatch(strippedLayer, /:has\(\s*input/);
    assert.doesNotMatch(strippedLayer, /:nth-of-type\(/);

    // Bundled into components and default index outputs
    const builtComponents = extractLayerBlocks(componentsCss, "components");
    assert.match(builtComponents, /\[role=["']?tablist["']?\]/);
    assert.match(builtComponents, /\[aria-selected=["']?true["']?\]/);
    assert.match(builtComponents, /\[role=["']?tabpanel["']?\]/);
    assert.match(componentsMinCss, /\[role=["']?tablist["']?\]/);
    assert.match(
      extractLayerBlocks(indexCss, "components"),
      /\[role=["']?tablist["']?\]/
    );
    assert.match(indexMinCss, /\[role=["']?tablist["']?\]/);
  });

  it("produces contract-valid components and index bundles", () => {
    assertStylesheetContract(componentsCss, {
      label: "dist/components.css",
      requireHeader: false,
    });
    assertStylesheetContract(componentsMinCss, {
      label: "dist/components.min.css",
      requireHeader: false,
    });
    assertStylesheetContract(indexCss, {
      label: "dist/index.css",
      requireHeader: false,
    });
    assertStylesheetContract(indexMinCss, {
      label: "dist/index.min.css",
      requireHeader: false,
    });
  });
});
