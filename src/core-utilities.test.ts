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
const UTILITIES_SOURCE_PATH = path.join(SRC_DIR, "core", "utilities.css");

let tmpOutDir = "";
let coreCss = "";
let coreMinCss = "";
let utilitiesLayer = "";
let themeLayer = "";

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

function extractRuleBlock(css: string, selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(`(?:^|[,}\\s])${escaped}\\s*\\{`);
  const match = pattern.exec(css);
  if (!match) return "";
  const openIndex = css.indexOf("{", match.index);
  if (openIndex === -1) return "";

  return sliceBalancedBlock(css, openIndex);
}

before(async () => {
  tmpOutDir = await fs.mkdtemp(
    path.join(os.tmpdir(), "no-more-css-utilities-")
  );
  await buildAllCss({ outDir: tmpOutDir });

  [coreCss, coreMinCss] = await Promise.all([
    fs.readFile(path.join(tmpOutDir, "core.css"), "utf8"),
    fs.readFile(path.join(tmpOutDir, "core.min.css"), "utf8"),
  ]);

  utilitiesLayer = extractLayerBlocks(coreCss, "utilities");
  themeLayer = extractLayerBlocks(coreCss, "theme");
});

after(async () => {
  if (tmpOutDir) {
    await fs.rm(tmpOutDir, { recursive: true, force: true });
  }
});

describe("Core utilities — contract & layer hygiene", () => {
  it("provides src/core/utilities.css inside @layer utilities with zero violations", async () => {
    const source = await fs.readFile(UTILITIES_SOURCE_PATH, "utf8");
    assertNoUnlayeredRules(source, "src/core/utilities.css");
    assertNoImportant(source, "src/core/utilities.css");
    assertNoHyphenlessCustomTags(source, "src/core/utilities.css");
    assertNoAtProperty(source, "src/core/utilities.css");
    assertStylesheetContract(coreCss, {
      label: "dist/core.css",
      requireHeader: false,
    });
    assertStylesheetContract(coreMinCss, {
      label: "dist/core.min.css",
      requireHeader: false,
    });
  });

  it("defines flex helpers using class selectors only", () => {
    assert.match(extractRuleBlock(utilitiesLayer, ".row"), /display:\s*flex/);
    assert.match(
      extractRuleBlock(utilitiesLayer, ".row"),
      /flex-direction:\s*row/
    );

    assert.match(
      extractRuleBlock(utilitiesLayer, ".column"),
      /display:\s*flex/
    );
    assert.match(
      extractRuleBlock(utilitiesLayer, ".column"),
      /flex-direction:\s*column/
    );

    assert.match(
      extractRuleBlock(utilitiesLayer, ".wrap"),
      /flex-wrap:\s*wrap/
    );
    assert.match(
      extractRuleBlock(utilitiesLayer, ".wrap-reverse"),
      /flex-wrap:\s*wrap-reverse/
    );
    assert.match(extractRuleBlock(utilitiesLayer, ".grow"), /flex-grow:\s*1/);
  });

  it("defines an intrinsic responsive .grid primitive and .col-span-full", () => {
    const gridRule = extractRuleBlock(utilitiesLayer, ".grid");
    assert.match(gridRule, /display:\s*grid/);
    assert.match(
      gridRule,
      /grid-template-columns:\s*repeat\(\s*auto-fit,\s*minmax\(\s*min\(\s*var\(--grid-min,\s*16rem\),\s*100%\s*\),\s*1fr\s*\)\s*\)/
    );

    assert.match(
      extractRuleBlock(utilitiesLayer, ".col-span-full"),
      /grid-column:\s*1\s*\/\s*-1/
    );
  });

  it("defines essential alignment helpers across flex and grid containers", () => {
    const alignItems = {
      ".items-start": "start",
      ".items-end": "end",
      ".items-center": "center",
      ".items-baseline": "baseline",
      ".items-stretch": "stretch",
    };
    for (const [selector, value] of Object.entries(alignItems)) {
      assert.match(
        extractRuleBlock(utilitiesLayer, selector),
        new RegExp(`align-items:\\s*${value}`),
        `${selector} must set align-items: ${value}`
      );
    }

    const justifyContent = {
      ".justify-start": "start",
      ".justify-end": "end",
      ".justify-center": "center",
      ".justify-between": "space-between",
      ".justify-around": "space-around",
      ".justify-evenly": "space-evenly",
    };
    for (const [selector, value] of Object.entries(justifyContent)) {
      assert.match(
        extractRuleBlock(utilitiesLayer, selector),
        new RegExp(`justify-content:\\s*${value}`),
        `${selector} must set justify-content: ${value}`
      );
    }

    assert.match(
      extractRuleBlock(utilitiesLayer, ".place-items-center"),
      /place-items:\s*center/,
      ".place-items-center must set place-items: center"
    );

    const alignSelf = {
      ".self-start": "start",
      ".self-center": "center",
      ".self-end": "end",
    };
    for (const [selector, value] of Object.entries(alignSelf)) {
      assert.match(
        extractRuleBlock(utilitiesLayer, selector),
        new RegExp(`align-self:\\s*${value}`),
        `${selector} must set align-self: ${value}`
      );
    }
  });

  it("defines the capped 7-step T-shirt spacing scale for all-sides .gap-*, .p-*, and .m-*", () => {
    const scale: Record<string, string> = {
      none: "0",
      xs: "0?\\.25rem",
      sm: "0?\\.5rem",
      md: "1rem",
      lg: "1\\.5rem",
      xl: "2rem",
      "2xl": "3rem",
    };

    for (const [step, valuePattern] of Object.entries(scale)) {
      assert.match(
        themeLayer,
        new RegExp(`--space-${step}:\\s*${valuePattern}(?:\\s*;|$|\\s)`),
        `theme layer must define --space-${step}: ${valuePattern}`
      );

      assert.match(
        extractRuleBlock(utilitiesLayer, `.gap-${step}`),
        new RegExp(`gap:\\s*var\\(--space-${step}\\)`),
        `.gap-${step} must reference var(--space-${step})`
      );
      assert.match(
        extractRuleBlock(utilitiesLayer, `.p-${step}`),
        new RegExp(`padding:\\s*var\\(--space-${step}\\)`),
        `.p-${step} must reference var(--space-${step})`
      );
      assert.match(
        extractRuleBlock(utilitiesLayer, `.m-${step}`),
        new RegExp(`margin:\\s*var\\(--space-${step}\\)`),
        `.m-${step} must reference var(--space-${step})`
      );
    }
  });

  it("defines .w-full, .h-full, .visually-hidden, [hidden] protection, and control-scoped density modifiers (.xs..xl)", () => {
    assert.match(extractRuleBlock(utilitiesLayer, ".w-full"), /width:\s*100%/);
    assert.match(extractRuleBlock(utilitiesLayer, ".h-full"), /height:\s*100%/);

    const visuallyHidden = extractRuleBlock(utilitiesLayer, ".visually-hidden");
    assert.match(visuallyHidden, /position:\s*absolute/);
    assert.match(visuallyHidden, /overflow:\s*hidden/);
    assert.match(visuallyHidden, /clip-path:\s*inset\(50%\)/);

    const densitySizes = ["xs", "sm", "md", "lg", "xl"] as const;
    const fontSizes: number[] = [];
    for (const size of densitySizes) {
      const selector = `:where(button, a[role="button"], input, select, textarea).${size}`;
      const block = extractRuleBlock(utilitiesLayer, selector);
      assert.ok(
        block.length > 0,
        `utilities layer must define control-scoped .${size} density modifier`
      );
      assert.match(block, /padding-block:/);
      assert.match(block, /padding-inline:/);
      const fontSizeMatch = /font-size:\s*([\d.]+)rem/.exec(block);
      assert.ok(
        fontSizeMatch,
        `.${size} density modifier must declare a rem font-size`
      );
      fontSizes.push(Number.parseFloat(fontSizeMatch[1]));
    }
    for (let i = 1; i < fontSizes.length; i += 1) {
      assert.ok(
        fontSizes[i] > fontSizes[i - 1],
        `density font-size scale must strictly increase (${densitySizes[i - 1]}=${fontSizes[i - 1]}rem, ${densitySizes[i]}=${fontSizes[i]}rem)`
      );
    }

    const rowIndex = utilitiesLayer.indexOf(".row");
    const columnIndex = utilitiesLayer.indexOf(".column");
    const gridIndex = utilitiesLayer.indexOf(".grid");
    const hiddenIndex = utilitiesLayer.lastIndexOf("[hidden]");
    assert.ok(hiddenIndex > rowIndex, "[hidden] must appear after .row");
    assert.ok(hiddenIndex > columnIndex, "[hidden] must appear after .column");
    assert.ok(hiddenIndex > gridIndex, "[hidden] must appear after .grid");
    assert.match(
      extractRuleBlock(utilitiesLayer, "[hidden]"),
      /display:\s*none/
    );
  });

  it("omits removed legacy fixed grid, directional spacing, numeric utility, and uppercase density classes", () => {
    const forbiddenPatterns: Array<[string, RegExp]> = [
      [".grid-cols-*", /\.grid-cols-[a-z0-9-]+/],
      [".grid-rows-*", /\.grid-rows-[a-z0-9-]+/],
      [".col-span-1..4", /\.col-span-[1-4]\b/],
      [".row-span-*", /\.row-span-[a-z0-9-]+/],
      [
        "directional spacing (.px/.py/.pt/.pr/.pb/.pl/.mx/.my/.mt/.mr/.mb/.ml-*)",
        /\.(?:p|m)[xytrbl]-[a-z0-9-]+/,
      ],
      ["numeric spacing (.gap-N/.p-N/.m-N)", /\.(?:gap|p|m)-\d+\b/],
      ["uppercase density (.XS/.S/.L/.XL)", /\.(?:XS|S|L|XL)\b/],
      [".container", /\.container\b/],
      [".blog", /\.blog\b/],
    ];

    for (const [label, pattern] of forbiddenPatterns) {
      assert.doesNotMatch(
        utilitiesLayer,
        pattern,
        `Core utilities must omit ${label}`
      );
    }
  });
});
