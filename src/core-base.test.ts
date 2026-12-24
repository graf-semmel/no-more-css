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

let tmpOutDir = "";
let coreCss = "";
let coreMinCss = "";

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

function extractRuleBlock(css: string, selectorPattern: RegExp): string {
  const match = selectorPattern.exec(css);
  if (!match) return "";
  const openIndex = css.indexOf("{", match.index);
  if (openIndex === -1) return "";

  return sliceBalancedBlock(css, openIndex);
}

before(async () => {
  tmpOutDir = await fs.mkdtemp(path.join(os.tmpdir(), "no-more-css-base-"));
  await buildAllCss({ outDir: tmpOutDir });

  [coreCss, coreMinCss] = await Promise.all([
    fs.readFile(path.join(tmpOutDir, "core.css"), "utf8"),
    fs.readFile(path.join(tmpOutDir, "core.min.css"), "utf8"),
  ]);
});

after(async () => {
  if (tmpOutDir) {
    await fs.rm(tmpOutDir, { recursive: true, force: true });
  }
});

describe("Core @layer base — landmarks", () => {
  it("scopes page-level landmark defaults to direct body children and keeps bare tags safe", () => {
    const baseLayer = extractLayerBlocks(coreCss, "base");
    assert.ok(baseLayer.length > 0, "core.css must define @layer base");

    assert.match(baseLayer, /body\s*>\s*header\s*\{/);
    assert.match(baseLayer, /body\s*>\s*main\s*\{/);
    assert.match(baseLayer, /body\s*>\s*footer\s*\{/);

    // Must not hijack nested <header>, <footer>, or <section> elements
    assert.doesNotMatch(baseLayer, /(^|[},])\s*header\s*\{/m);
    assert.doesNotMatch(baseLayer, /(^|[},])\s*footer\s*\{/m);
    assert.doesNotMatch(baseLayer, /(^|[},])\s*section\s*\{/m);

    // Content <aside> inside main/article is a subtle callout, never a 300px drawer
    const asideRule = extractRuleBlock(
      baseLayer,
      /:is\(main,\s*article\)\s*aside\s*\{/m
    );
    assert.ok(
      asideRule.length > 0,
      "expected scoped content aside callout rule"
    );
    assert.match(asideRule, /background-color:\s*var\(--surface\)/);
    assert.match(asideRule, /color:\s*var\(--surface-content\)/);
    assert.doesNotMatch(asideRule, /300px/);
    assert.doesNotMatch(baseLayer, /(^|[},])\s*aside\s*\{/m);
    assert.doesNotMatch(
      baseLayer,
      /input\[type="checkbox"\]:first-child:checked/
    );
  });
});

describe("Core @layer base — typography", () => {
  it("sets direct CSS properties on headings with fluid sizing and zero variable leaks", () => {
    const baseLayer = extractLayerBlocks(coreCss, "base");

    for (const heading of ["h1", "h2", "h3", "h4", "h5", "h6"]) {
      const rule = extractRuleBlock(
        baseLayer,
        new RegExp(`(^|[}])\\s*${heading}\\s*\\{`, "m")
      );
      assert.ok(rule.length > 0, `expected ${heading} rule in @layer base`);
      assert.match(rule, /font-size:/);
      assert.match(rule, /font-weight:/);
      assert.doesNotMatch(rule, /--font-size:/);
      assert.doesNotMatch(rule, /--font-weight:/);
    }

    assert.match(baseLayer, /text-wrap:\s*balance/);
    assert.match(baseLayer, /text-wrap:\s*pretty/);
    assert.match(baseLayer, /clamp\(/);
  });

  it("keeps inline emphasis tags theme-safe without forced brand violet or strong size jumps", () => {
    const baseLayer = extractLayerBlocks(coreCss, "base");
    assert.doesNotMatch(baseLayer, /h[1-6]\s*>\s*strong|h[1-6]\s+strong/);

    const emphasisRule = extractRuleBlock(
      baseLayer,
      /(^|[},])\s*b,\s*strong\s*\{/m
    );
    assert.ok(emphasisRule.length > 0, "expected b, strong rule");
    assert.match(emphasisRule, /font-weight:/);
    assert.doesNotMatch(emphasisRule, /color:\s*var\(--secondary\)/);

    const emRule = extractRuleBlock(baseLayer, /(^|[},])\s*em\s*\{/m);
    assert.ok(emRule.length > 0, "expected em rule");
    assert.doesNotMatch(emRule, /color:\s*var\(--secondary\)/);
  });
});

describe("Core @layer base — elements", () => {
  it("styles links, lists, tables, code, and media using Core theme tokens without legacy hacks", () => {
    const baseLayer = extractLayerBlocks(coreCss, "base");

    // Links use Core tokens and never rely on bare :focus for rings
    assert.match(baseLayer, /(^|[},])\s*a(?::not\(\[role="button"\]\))?\s*\{/m);
    assert.doesNotMatch(baseLayer, /a:focus\s*\{/);

    // Lists stay semantic without utility-creep list-style classes
    assert.match(baseLayer, /ul,\s*ol\s*\{/);
    assert.match(baseLayer, /(^|[},])\s*dt\s*\{/m);
    assert.match(baseLayer, /(^|[},])\s*dd\s*\{/m);
    assert.doesNotMatch(baseLayer, /\.lower-roman|\.upper-roman|\.no-marker/);

    // Tables replace hardcoded light-mode hsl() with var(--surface)
    assert.match(baseLayer, /(^|[},])\s*table\s*\{/m);
    assert.doesNotMatch(baseLayer, /hsl\(0,\s*0%,\s*95%\)/);

    // Code and figure/figcaption
    assert.match(baseLayer, /font-family:\s*var\(--font-mono\)/);
    assert.match(baseLayer, /(^|[},])\s*figcaption\s*\{/m);
  });

  it("styles buttons as solid consumers of semantic intents with --_* private tokens and single-source density modifiers", () => {
    const baseLayer = extractLayerBlocks(coreCss, "base");
    const utilitiesLayer = extractLayerBlocks(coreCss, "utilities");

    assert.match(baseLayer, /button,/);
    assert.match(baseLayer, /var\(--background-color,\s*var\(--primary\)\)/);
    assert.match(
      baseLayer,
      /var\(--foreground-color,\s*var\(--primary-content\)\)/
    );
    assert.match(baseLayer, /var\(--background-color-hover,\s*color-mix\(/);
    assert.match(baseLayer, /var\(--transition-duration\)/);
    assert.match(baseLayer, /--_/);
    assert.doesNotMatch(baseLayer, /\.(XS|S|L|XL)\b/);

    // Density modifiers live solely in @layer utilities, not shadowed in @layer base
    assert.doesNotMatch(baseLayer, /\.(xs|sm|md|lg|xl)\b/);
    assert.match(utilitiesLayer, /\.xs\b/);
    assert.match(utilitiesLayer, /\.sm\b/);
    assert.match(utilitiesLayer, /\.md\b/);
    assert.match(utilitiesLayer, /\.lg\b/);
    assert.match(utilitiesLayer, /\.xl\b/);
  });
});

describe("Core @layer base — forms", () => {
  it("styles semantic form structure and validation states without label[aria-errormessage] or :user-valid", () => {
    const baseLayer = extractLayerBlocks(coreCss, "base");

    assert.match(baseLayer, /(^|[},])\s*form\s*\{/m);
    assert.match(baseLayer, /(^|[},])\s*fieldset\s*\{/m);
    assert.match(baseLayer, /(^|[},])\s*legend\s*\{/m);
    assert.match(baseLayer, /(^|[},])\s*label\s*\{/m);

    assert.match(baseLayer, /:user-invalid/);
    assert.match(baseLayer, /\[aria-invalid="true"\]/);
    assert.match(baseLayer, /\[aria-invalid="false"\]/);
    assert.doesNotMatch(baseLayer, /:user-valid/);
    assert.doesNotMatch(baseLayer, /\[aria-errormessage\]/);
  });

  it('styles switches, [role="group"], and select indicators directly in Core', async () => {
    const formsSource = await fs.readFile(
      path.join(SRC_DIR, "core", "forms.css"),
      "utf8"
    );
    const baseLayer = extractLayerBlocks(coreCss, "base");

    assert.match(
      formsSource,
      /input\[type="checkbox"\]\[role="switch"\]/,
      'Core forms.css must style input[type="checkbox"][role="switch"]'
    );
    assert.match(formsSource, /\[role="group"\]/);
    assert.match(baseLayer, /select\s*\{[^}]*background-image:/);
    assert.match(formsSource, /:focus-visible/);
    assert.match(formsSource, /@media\s*\(forced-colors:\s*active\)/);
  });

  it("uses theme-adaptive currentColor styling without decorative wrapped field icons", async () => {
    const formsSource = await fs.readFile(
      path.join(SRC_DIR, "core", "forms.css"),
      "utf8"
    );
    const baseLayer = extractLayerBlocks(coreCss, "base");

    assert.match(baseLayer, /mask-image:/);
    assert.match(baseLayer, /currentColor/i);
    assert.doesNotMatch(
      formsSource,
      /label:has\(>\s*input\[type="(email|password|tel|url|number)"\]\)::after/
    );
    assert.doesNotMatch(baseLayer, /fill='%23FF004D'/);
  });
});

describe("Core @layer base — native interactive primitives", () => {
  it("styles details/summary, dialog, popover, progress, and meter using Top Layer with zero z-index", async () => {
    const baseLayer = extractLayerBlocks(coreCss, "base");
    const primitivesSource = await fs.readFile(
      path.join(SRC_DIR, "core", "primitives.css"),
      "utf8"
    );

    assert.match(baseLayer, /(^|[},])\s*details\s*\{/m);
    assert.match(baseLayer, /(^|[},])\s*summary\s*\{/m);
    assert.match(baseLayer, /(^|[},])\s*dialog\s*\{/m);
    assert.match(baseLayer, /dialog::backdrop/);
    assert.match(baseLayer, /\[popover\]/);
    assert.match(baseLayer, /(^|[},])\s*progress\s*\{/m);
    assert.match(baseLayer, /(^|[},])\s*meter\s*\{/m);

    // Rely on native Top Layer stacking instead of z-index wars
    assert.doesNotMatch(baseLayer, /z-index:/);

    // Top Layer overlays use reduced-motion-gated @starting-style + allow-discrete transitions
    assert.match(primitivesSource, /@starting-style/);
    assert.match(primitivesSource, /allow-discrete/);
    assert.match(
      primitivesSource,
      /display\s+var\(--transition-duration\)\s+allow-discrete/
    );
    assert.match(
      primitivesSource,
      /overlay\s+var\(--transition-duration\)\s+allow-discrete/
    );

    // Progress consumes Core semantic intent context variable
    assert.match(baseLayer, /var\(--background-color,\s*var\(--primary\)\)/);

    // Meter optimum value honors semantic intent override while keeping warning/danger defaults
    assert.match(
      primitivesSource,
      /&::-webkit-meter-optimum-value\s*\{[^}]*var\(--background-color,\s*var\(--success\)\)/
    );
    assert.match(
      primitivesSource,
      /&:-moz-meter-optimum::-moz-meter-bar\s*\{[^}]*var\(--background-color,\s*var\(--success\)\)/
    );
    assert.match(
      primitivesSource,
      /&::-webkit-meter-suboptimum-value\s*\{[^}]*var\(--warning\)/
    );
    assert.match(
      primitivesSource,
      /&::-webkit-meter-even-less-good-value\s*\{[^}]*var\(--danger\)/
    );
  });

  it("keeps all Core base stylesheets strictly contract-compliant", async () => {
    const files = [
      "landmarks.css",
      "typography.css",
      "elements.css",
      "forms.css",
      "primitives.css",
    ];
    for (const file of files) {
      const label = `src/core/${file}`;
      const content = await fs.readFile(
        path.join(SRC_DIR, "core", file),
        "utf8"
      );
      assertNoUnlayeredRules(content, label);
      assertNoImportant(content, label);
      assertNoHyphenlessCustomTags(content, label);
      assertNoAtProperty(content, label);
    }
    assertStylesheetContract(coreCss, {
      label: "dist/core.css",
      requireHeader: false,
    });
    assertStylesheetContract(coreMinCss, {
      label: "dist/core.min.css",
      requireHeader: false,
    });
  });
});
