import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const CURRENT_DIR = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(CURRENT_DIR, "..");
const docsSrcDir = path.join(repoRoot, "docs", "src");
const docsPagesDir = path.join(docsSrcDir, "pages");

const ANNOTATED_PAGES = [
  "theme.astro",
  "typo.astro",
  "form.astro",
  "interactive.astro",
  "layout.astro",
  "components.astro",
  "layouts.astro",
] as const;

describe("Layer 4 Teaching layer — CSS Anatomy annotations", () => {
  it("provides a reusable CssAnatomy.astro component with feature and avoids props", () => {
    const componentPath = path.join(
      docsSrcDir,
      "components",
      "CssAnatomy.astro"
    );
    assert.ok(
      existsSync(componentPath),
      "docs/src/components/CssAnatomy.astro must exist"
    );
    const content = readFileSync(componentPath, "utf8");
    assert.match(content, /feature/);
    assert.match(content, /avoids/);
    assert.match(content, /CSS Anatomy/);
  });

  it("includes CSS Anatomy breakdowns across every Core, Component, and Layout docs page", () => {
    for (const page of ANNOTATED_PAGES) {
      const pagePath = path.join(docsPagesDir, page);
      assert.ok(existsSync(pagePath), `docs/src/pages/${page} must exist`);
      const content = readFileSync(pagePath, "utf8");
      assert.match(
        content,
        /CssAnatomy/,
        `docs/src/pages/${page} must import and render <CssAnatomy>`
      );
      assert.match(
        content,
        /<CssAnatomy[\s\S]*?feature=/,
        `docs/src/pages/${page} must specify the Baseline 2024+ feature(s)`
      );
      assert.match(
        content,
        /<CssAnatomy[\s\S]*?avoids=/,
        `docs/src/pages/${page} must specify the antipattern avoided`
      );
    }
  });

  it("covers every core Baseline 2024+ anatomy topic across the docs pages", () => {
    const combined = ANNOTATED_PAGES.map((page) =>
      readFileSync(path.join(docsPagesDir, page), "utf8")
    ).join("\n");

    const requiredTopics: Array<[string, RegExp]> = [
      ["cascade layers (@layer)", /@layer/],
      ["color-mix(in oklch, ...)", /color-mix\(in oklch/],
      ["derived override tokens", /derived override token/i],
      ["light-dark() + color-scheme", /light-dark\(\)/],
      ["color-scheme", /color-scheme/],
      ["intrinsic .grid", /auto-fit/],
      ["Top Layer vs. z-index", /Top Layer/i],
      ["z-index avoidance", /z-index/],
      ["native [popover]", /\[popover\]/],
      ["native <dialog>", /dialog/i],
      ["native <details>", /details/i],
      ["Container Queries (@container)", /@container/],
    ];

    for (const [label, pattern] of requiredTopics) {
      assert.match(
        combined,
        pattern,
        `annotated docs pages must explain "${label}"`
      );
    }
  });
});

describe("Layer 4 Teaching layer — Breaking out cleanly guide", () => {
  it("publishes breaking-out.astro linked from Layout.astro nav", () => {
    const guidePath = path.join(docsPagesDir, "breaking-out.astro");
    assert.ok(
      existsSync(guidePath),
      "docs/src/pages/breaking-out.astro must exist"
    );

    const navLayout = readFileSync(
      path.join(docsSrcDir, "layouts", "Layout.astro"),
      "utf8"
    );
    assert.match(
      navLayout,
      /\/breaking-out\b/,
      "docs/src/layouts/Layout.astro must link to /breaking-out"
    );
  });

  it("demonstrates unlayered overrides, scoping, @layer recipe integration, and Astro guidance", () => {
    const guide = readFileSync(
      path.join(docsPagesDir, "breaking-out.astro"),
      "utf8"
    );

    assert.match(guide, /unlayered/i);
    assert.match(guide, /!important/);
    assert.match(
      guide,
      /@layer reset, theme, base, layout, components, utilities;/
    );
    assert.match(guide, /@layer components/);
    assert.match(guide, /@layer layout/);
    assert.match(guide, /is:global/);
    assert.match(guide, /scoped/i);
    assert.match(guide, /--primary-hover/);
  });
});

describe("Layer 4 Teaching layer — glossary terminology & source-as-textbook", () => {
  it("avoids deprecated glossary terms in annotated docs pages", () => {
    const pages = [...ANNOTATED_PAGES, "breaking-out.astro"];
    const avoidedTerms: Array<[string, RegExp]> = [
      ["classless base", /\bclassless base\b/i],
      ["computed token", /\bcomputed token\b/i],
      ["tutorial layer", /\btutorial layer\b/i],
      ["style variant", /\bstyle variant\b/i],
    ];

    for (const page of pages) {
      const content = readFileSync(path.join(docsPagesDir, page), "utf8");
      for (const [label, pattern] of avoidedTerms) {
        assert.doesNotMatch(
          content,
          pattern,
          `docs/src/pages/${page} should avoid deprecated term "${label}" (see GLOSSARY.md)`
        );
      }
    }
  });

  it("keeps concise source-as-textbook comments in every Core and Component CSS module", () => {
    for (const dir of ["core", "components"]) {
      const fullDir = path.join(repoRoot, "src", dir);
      const cssFiles = readdirSync(fullDir).filter((f) => f.endsWith(".css"));
      assert.ok(cssFiles.length > 0, `expected CSS files in src/${dir}`);

      for (const file of cssFiles) {
        const content = readFileSync(path.join(fullDir, file), "utf8");
        const commentCount = (content.match(/\/\*[\s\S]*?\*\//g) ?? []).length;
        assert.ok(
          commentCount >= 2,
          `src/${dir}/${file} should include header + rationale comments (found ${commentCount})`
        );
      }
    }
  });
});
