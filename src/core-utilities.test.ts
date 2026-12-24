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

  it("defines shared container and item alignment helpers", () => {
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
      ".content-start": "start",
      ".content-end": "end",
      ".content-center": "center",
      ".content-between": "space-between",
      ".content-around": "space-around",
      ".content-evenly": "space-evenly",
      ".content-stretch": "stretch",
    };
    for (const [selector, value] of Object.entries(justifyContent)) {
      assert.match(
        extractRuleBlock(utilitiesLayer, selector),
        new RegExp(`justify-content:\\s*${value}`),
        `${selector} must set justify-content: ${value}`
      );
    }

    const justifyItems = {
      ".justify-items-start": "start",
      ".justify-items-end": "end",
      ".justify-items-center": "center",
      ".justify-items-stretch": "stretch",
    };
    for (const [selector, value] of Object.entries(justifyItems)) {
      assert.match(
        extractRuleBlock(utilitiesLayer, selector),
        new RegExp(`justify-items:\\s*${value}`),
        `${selector} must set justify-items: ${value}`
      );
    }

    const placeItems = {
      ".place-items-start": "start",
      ".place-items-end": "end",
      ".place-items-center": "center",
      ".place-items-stretch": "stretch",
    };
    for (const [selector, value] of Object.entries(placeItems)) {
      assert.match(
        extractRuleBlock(utilitiesLayer, selector),
        new RegExp(`place-items:\\s*${value}`),
        `${selector} must set place-items: ${value}`
      );
    }

    const alignSelf = {
      ".align-self-auto": "auto",
      ".align-self-start": "start",
      ".align-self-end": "end",
      ".align-self-center": "center",
      ".align-self-stretch": "stretch",
      ".align-self-baseline": "baseline",
    };
    for (const [selector, value] of Object.entries(alignSelf)) {
      assert.match(
        extractRuleBlock(utilitiesLayer, selector),
        new RegExp(`align-self:\\s*${value}`),
        `${selector} must set align-self: ${value}`
      );
    }

    const justifySelf = {
      ".justify-self-auto": "auto",
      ".justify-self-start": "start",
      ".justify-self-end": "end",
      ".justify-self-center": "center",
      ".justify-self-stretch": "stretch",
    };
    for (const [selector, value] of Object.entries(justifySelf)) {
      assert.match(
        extractRuleBlock(utilitiesLayer, selector),
        new RegExp(`justify-self:\\s*${value}`),
        `${selector} must set justify-self: ${value}`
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

  it("defines .w-full, .h-full, and lowercase interactive density modifiers (.xs..xl)", () => {
    assert.match(extractRuleBlock(utilitiesLayer, ".w-full"), /width:\s*100%/);
    assert.match(extractRuleBlock(utilitiesLayer, ".h-full"), /height:\s*100%/);

    for (const size of ["xs", "sm", "md", "lg", "xl"]) {
      const block = extractRuleBlock(utilitiesLayer, `.${size}`);
      assert.ok(
        block.length > 0,
        `utilities layer must define .${size} density modifier`
      );
      assert.match(block, /padding-block:/);
      assert.match(block, /padding-inline:/);
      assert.match(block, /font-size:\s*var\(--text-/);
    }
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
