import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { buildAllCss } from "./build-css.ts";
import {
  assertNoHyphenlessCustomTags,
  assertNoImportant,
  assertNoUnlayeredRules,
  assertStylesheetContract,
} from "./stylesheet-contract.ts";

const SRC_DIR = path.dirname(fileURLToPath(import.meta.url));

let tmpOutDir = "";
let coreCss = "";
let coreMinCss = "";
let indexCss = "";
let indexMinCss = "";
let colorsCss = "";
let colorsMinCss = "";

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
  tmpOutDir = await fs.mkdtemp(path.join(os.tmpdir(), "no-more-css-core-"));
  await buildAllCss({ outDir: tmpOutDir });

  [coreCss, coreMinCss, indexCss, indexMinCss, colorsCss, colorsMinCss] =
    await Promise.all([
      fs.readFile(path.join(tmpOutDir, "core.css"), "utf8"),
      fs.readFile(path.join(tmpOutDir, "core.min.css"), "utf8"),
      fs.readFile(path.join(tmpOutDir, "index.css"), "utf8"),
      fs.readFile(path.join(tmpOutDir, "index.min.css"), "utf8"),
      fs.readFile(path.join(tmpOutDir, "colors.css"), "utf8"),
      fs.readFile(path.join(tmpOutDir, "colors.min.css"), "utf8"),
    ]);
});

after(async () => {
  if (tmpOutDir) {
    await fs.rm(tmpOutDir, { recursive: true, force: true });
  }
});

describe("Core foundation — @layer reset", () => {
  it("declares the canonical layer header and passes stylesheet contracts", async () => {
    const source = await fs.readFile(path.join(SRC_DIR, "core.css"), "utf8");
    assertStylesheetContract(source, {
      label: "src/core.css",
      requireHeader: true,
    });
    assertStylesheetContract(coreCss, {
      label: "dist/core.css",
      requireHeader: false,
    });
    assertStylesheetContract(coreMinCss, {
      label: "dist/core.min.css",
      requireHeader: false,
    });
  });

  it("defines modern document reset rules strictly inside @layer reset", () => {
    const resetLayer = extractLayerBlocks(coreCss, "reset");
    assert.ok(resetLayer.length > 0, "core.css must define @layer reset");

    assert.match(resetLayer, /\*,\s*\*?::?before,\s*\*?::?after/);
    assert.match(resetLayer, /box-sizing:\s*border-box/);
    assert.match(resetLayer, /min-height:\s*100dvh/);
    assert.match(resetLayer, /background-color:\s*var\(--background\)/);
    assert.match(resetLayer, /color:\s*var\(--background-content\)/);
    assert.match(resetLayer, /font-family:\s*var\(--font-sans\)/);
    assert.match(resetLayer, /margin:\s*0/);
    assert.match(resetLayer, /img,\s*picture,\s*video,\s*canvas,\s*svg/);
    assert.match(resetLayer, /max-inline-size:\s*100%/);
    assert.match(resetLayer, /input,\s*button,\s*textarea,\s*select/);
    assert.match(resetLayer, /font:\s*inherit/);

    assert.doesNotMatch(resetLayer, /100vw/);
    assert.doesNotMatch(resetLayer, /overflow-x:\s*hidden/);
    assert.match(
      resetLayer,
      /@media\s*\(prefers-reduced-motion:\s*no-preference\)\s*\{[\s\S]*scroll-behavior:\s*smooth/
    );
  });
});

describe("Core foundation — @layer theme", () => {
  it("configures color-scheme: light dark on :root and root/subtree [data-theme] overrides", () => {
    const themeLayer = extractLayerBlocks(coreCss, "theme");
    assert.ok(themeLayer.length > 0, "core.css must define @layer theme");

    const rootBlock = extractRuleBlock(themeLayer, /:root\s*\{/);
    assert.match(rootBlock, /color-scheme:\s*light dark/);

    const lightBlock = extractRuleBlock(
      themeLayer,
      /(?<!:root)\[data-theme=["']?light["']?\]\s*\{/
    );
    assert.match(lightBlock, /color-scheme:\s*light\b/);

    const darkBlock = extractRuleBlock(
      themeLayer,
      /(?<!:root)\[data-theme=["']?dark["']?\]\s*\{/
    );
    assert.match(darkBlock, /color-scheme:\s*dark\b/);

    assert.match(
      themeLayer,
      /\[data-theme=["']?light["']?\],\s*\[data-theme=["']?dark["']?\]\s*\{[\s\S]*background-color:\s*var\(--background\)[\s\S]*color:\s*var\(--background-content\)/
    );
  });

  it("defines minimal public light-dark() OKLCH semantic tokens and explicit contrast pairs", () => {
    const themeLayer = extractLayerBlocks(coreCss, "theme");
    const rootBlock = extractRuleBlock(themeLayer, /:root\s*\{/);

    const requiredColorTokens = [
      "--primary",
      "--primary-content",
      "--secondary",
      "--secondary-content",
      "--success",
      "--success-content",
      "--danger",
      "--danger-content",
      "--warning",
      "--warning-content",
      "--info",
      "--info-content",
      "--background",
      "--background-content",
      "--background-content-muted",
      "--surface",
      "--surface-content",
      "--disabled",
      "--disabled-content",
      "--border-color",
    ];

    for (const token of requiredColorTokens) {
      const pattern = new RegExp(`${token}:\\s*light-dark\\(\\s*oklch\\(`);
      assert.match(
        rootBlock,
        pattern,
        `${token} must be defined with light-dark(oklch(...), oklch(...))`
      );
    }

    // Core theme tokens must not depend on the optional 18-hue palette.
    assert.doesNotMatch(
      rootBlock,
      /var\(--(?:grey|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d+\)/
    );

    // Minified bundle must preserve light-dark() and oklch() without downleveling.
    assert.match(coreMinCss, /light-dark\(/);
    assert.match(coreMinCss, /oklch\(/);
  });

  it("defines typography, capped 7-step T-shirt spacing/radius scales, and a11y baseline tokens", () => {
    const themeLayer = extractLayerBlocks(coreCss, "theme");
    const rootBlock = extractRuleBlock(themeLayer, /:root\s*\{/);

    assert.match(rootBlock, /--font-sans:/);
    assert.match(rootBlock, /--font-mono:/);
    assert.match(rootBlock, /--radius:/);

    const spacingScale: Array<[string, string]> = [
      ["--space-none", "0"],
      ["--space-xs", "0.25rem"],
      ["--space-sm", "0.5rem"],
      ["--space-md", "1rem"],
      ["--space-lg", "1.5rem"],
      ["--space-xl", "2rem"],
      ["--space-2xl", "3rem"],
    ];

    for (const [token, value] of spacingScale) {
      const escaped = value.startsWith("0.")
        ? `0?\\.${value.slice(2)}`
        : value.replace(".", "\\.");
      assert.match(
        rootBlock,
        new RegExp(`${token}:\\s*${escaped}(?:;|$|\\s)`),
        `${token} must equal ${value}`
      );
    }
    assert.doesNotMatch(rootBlock, /--dim-/);

    for (const token of [
      "--text-xs",
      "--text-sm",
      "--text-md",
      "--text-lg",
      "--text-xl",
      "--text-2xl",
    ]) {
      assert.match(rootBlock, new RegExp(`${token}:`));
    }
    for (const token of ["--text-lg", "--text-xl", "--text-2xl"]) {
      assert.match(rootBlock, new RegExp(`${token}:\\s*clamp\\(`));
    }

    for (const token of [
      "--radius-none",
      "--radius-xs",
      "--radius-sm",
      "--radius-md",
      "--radius-lg",
      "--radius-xl",
      "--radius-2xl",
    ]) {
      assert.match(rootBlock, new RegExp(`${token}:`));
    }

    for (const token of [
      "--focus-ring-color",
      "--focus-ring-width",
      "--focus-ring-offset",
      "--focus-ring",
      "--transition-duration",
    ]) {
      assert.match(rootBlock, new RegExp(`${token}:`));
    }

    assert.match(
      themeLayer,
      /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{[\s\S]*--transition-duration:\s*0m?s/
    );
    assert.match(
      themeLayer,
      /@media\s*\(forced-colors:\s*active\)\s*\{[\s\S]*--focus-ring-color:\s*Highlight/
    );
  });
});

describe("Core foundation — derived override tokens, semantic intents, and surface modifiers", () => {
  it("leaves derived override tokens unset on :root and removes lightness-delta clamping", () => {
    const themeLayer = extractLayerBlocks(coreCss, "theme");
    const rootBlock = extractRuleBlock(themeLayer, /:root\s*\{/);

    assert.doesNotMatch(
      rootBlock,
      /--(?:primary|secondary|success|danger|warning|info|surface|disabled)-(?:hover|muted):/
    );
    assert.doesNotMatch(rootBlock, /--background-color-hover:/);
    assert.doesNotMatch(rootBlock, /--background-color-muted:/);
    assert.doesNotMatch(rootBlock, /--background-color-accent:/);
    assert.doesNotMatch(rootBlock, /--accent-delta:/);
    assert.doesNotMatch(coreCss, /oklch\(\s*from\s+[^)]*calc\(\s*l\s*[+-]/);
  });

  it("maps all 8 semantic intents in @layer utilities with unset-preserving derived override hooks", () => {
    const utilitiesLayer = extractLayerBlocks(coreCss, "utilities");
    assert.ok(
      utilitiesLayer.length > 0,
      "core.css must define @layer utilities"
    );

    const intents = [
      "primary",
      "secondary",
      "success",
      "danger",
      "warning",
      "info",
      "surface",
      "disabled",
    ];

    for (const intent of intents) {
      const rule = extractRuleBlock(
        utilitiesLayer,
        new RegExp(`\\.${intent}\\s*\\{`)
      );
      assert.ok(rule.length > 0, `Missing semantic intent .${intent}`);
      assert.match(
        rule,
        new RegExp(`--background-color:\\s*var\\(--${intent}\\)`)
      );
      assert.match(
        rule,
        new RegExp(`--foreground-color:\\s*var\\(--${intent}-content\\)`)
      );
      assert.match(
        rule,
        new RegExp(`--background-color-hover:\\s*var\\(--${intent}-hover\\)`)
      );
      assert.match(
        rule,
        new RegExp(`--background-color-muted:\\s*var\\(--${intent}-muted\\)`)
      );
    }
  });

  it("defines .outline and .muted surface modifiers using point-of-use color-mix(in oklch, ...)", () => {
    const utilitiesLayer = extractLayerBlocks(coreCss, "utilities");

    const outlineBlock = extractRuleBlock(utilitiesLayer, /\.outline\s*\{/);
    assert.match(outlineBlock, /background-color:\s*(?:transparent|#0000)/);
    assert.match(outlineBlock, /color:\s*var\(--background-color/);
    assert.match(outlineBlock, /border:\s*1px solid var\(--background-color/);

    const mutedBlock = extractRuleBlock(utilitiesLayer, /\.muted\s*\{/);
    assert.match(
      mutedBlock,
      /var\(--background-color-muted,\s*color-mix\(\s*in oklch,/
    );
    assert.match(
      mutedBlock,
      /color:\s*color-mix\(\s*in oklch,[\s\S]*var\(--background-content\)/
    );

    // Interactive hover is scoped to controls (not bare .outline:hover / .muted:hover)
    // and evaluates derived override tokens with color-mix toward the contrasting pole.
    assert.doesNotMatch(utilitiesLayer, /(?:^|\s)\.outline:hover\b/);
    assert.doesNotMatch(utilitiesLayer, /(?:^|\s)\.muted:hover\b/);
    assert.match(
      utilitiesLayer,
      /:is\([^)]*button[^)]*\)\.outline:hover:not\(:disabled\)[\s\S]*var\(--background-color-hover,\s*color-mix\(\s*in oklch,[\s\S]*var\(--foreground-color/
    );
    const mutedHoverBlock = extractRuleBlock(
      utilitiesLayer,
      /:is\([^)]*button[^)]*\)\.muted:hover:not\(:disabled\)\s*\{/
    );
    assert.ok(
      mutedHoverBlock.length > 0,
      "Missing interactive .muted:hover rule"
    );
    assert.match(
      mutedHoverBlock,
      /color-mix\(\s*in oklch,[\s\S]*var\(--background-color-muted,/
    );
    assert.doesNotMatch(mutedHoverBlock, /--background-color-hover/);

    // High-contrast resilience for outline and muted surfaces.
    assert.match(
      utilitiesLayer,
      /@media\s*\(forced-colors:\s*active\)[\s\S]*\.outline[\s\S]*ButtonBorder/i
    );
    assert.match(
      utilitiesLayer,
      /@media\s*\(forced-colors:\s*active\)[\s\S]*\.muted[\s\S]*CanvasText/i
    );

    // Minified bundle must preserve color-mix(in oklch, ...) without downleveling.
    assert.match(coreMinCss, /color-mix\(\s*in oklch,/);
  });
});

describe("Core foundation — accessibility baseline (@layer base)", () => {
  it("defines unified :focus-visible ring and forced-colors resilience", () => {
    const baseLayer = extractLayerBlocks(coreCss, "base");
    assert.ok(baseLayer.length > 0, "core.css must define @layer base");

    const focusBlock = extractRuleBlock(baseLayer, /:focus-visible\s*\{/);
    assert.match(focusBlock, /outline:\s*var\(--focus-ring\)/);
    assert.match(focusBlock, /outline-offset:\s*var\(--focus-ring-offset\)/);

    assert.match(
      baseLayer,
      /@media\s*\(forced-colors:\s*active\)[\s\S]*:focus-visible[\s\S]*Highlight/i
    );
  });
});

describe("Core foundation — optional 18-hue OKLCH Colors separation and module hygiene", () => {
  const PALETTE_HUES = [
    "grey",
    "red",
    "orange",
    "amber",
    "yellow",
    "lime",
    "green",
    "emerald",
    "teal",
    "cyan",
    "sky",
    "blue",
    "indigo",
    "violet",
    "purple",
    "fuchsia",
    "pink",
    "rose",
  ] as const;

  it("excludes all 18 OKLCH palette hues from Core and default entry points", () => {
    for (const [label, css] of [
      ["dist/core.css", coreCss],
      ["dist/core.min.css", coreMinCss],
      ["dist/index.css", indexCss],
      ["dist/index.min.css", indexMinCss],
    ] as const) {
      for (const hue of PALETTE_HUES) {
        assert.doesNotMatch(
          css,
          new RegExp(`--${hue}-\\d+:`),
          `${label} must not include optional palette hue --${hue}-*`
        );
      }
    }
  });

  it("ships all 18 OKLCH palette hues inside @layer theme in the optional Colors entry point", () => {
    assertStylesheetContract(colorsCss, {
      label: "dist/colors.css",
      requireHeader: false,
    });
    assertStylesheetContract(colorsMinCss, {
      label: "dist/colors.min.css",
      requireHeader: false,
    });

    const themeLayer = extractLayerBlocks(colorsCss, "theme");
    for (const hue of PALETTE_HUES) {
      assert.match(
        themeLayer,
        new RegExp(`--${hue}-50:\\s*oklch\\(`),
        `colors.css must define --${hue}-50 in oklch()`
      );
      assert.match(
        themeLayer,
        new RegExp(`--${hue}-950:\\s*oklch\\(`),
        `colors.css must define --${hue}-950 in oklch()`
      );
    }
  });

  it("keeps every src/core/*.css module free of unlayered rules, !important, custom tags, and @property", async () => {
    const coreDir = path.join(SRC_DIR, "core");
    const entries = await fs.readdir(coreDir);
    const cssFiles = entries.filter((name) => name.endsWith(".css")).sort();
    assert.ok(cssFiles.length > 0, "src/core must contain CSS modules");

    for (const file of cssFiles) {
      const css = await fs.readFile(path.join(coreDir, file), "utf8");
      const label = `src/core/${file}`;
      assertNoUnlayeredRules(css, label);
      assertNoImportant(css, label);
      assertNoHyphenlessCustomTags(css, label);
      assert.doesNotMatch(
        css,
        /@property\b/,
        `${label} must not register global @property rules`
      );
    }
  });
});
