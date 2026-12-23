import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { transform } from "lightningcss";
import { BASELINE_2024_TARGETS } from "./build-css.ts";
import {
  normalizeDeclarationValue,
  normalizeSelector,
  queryStylesheet,
} from "./css-query.ts";

function minifyCss(css: string): string {
  return Buffer.from(
    transform({
      filename: "fixture.css",
      code: Buffer.from(css, "utf8"),
      targets: BASELINE_2024_TARGETS,
      minify: true,
      errorRecovery: false,
    }).code
  ).toString("utf8");
}

describe("LightningCSS AST query helper", () => {
  it("handles empty stylesheets cleanly", () => {
    const query = queryStylesheet("");
    assert.deepEqual(query.rules, []);
    assert.deepEqual(query.layers(), []);
    assert.deepEqual(query.findRules(), []);
    assert.deepEqual(query.findDeclarations(), []);
    assert.equal(query.hasDeclaration({ property: "display" }), false);
    assert.equal(query.getDeclarationValue({ property: "display" }), undefined);
  });

  it("isolates rules by cascade layer including nested layers and unlayered rules", () => {
    const css = `
      @layer reset, theme, base;
      body { margin: 1rem; }
      @layer reset {
        body { margin: 0; }
      }
      @layer theme {
        @layer tokens {
          :root { --space-md: 1rem; }
        }
      }
    `;
    const query = queryStylesheet(css);
    assert.deepEqual(query.layers(), ["reset", "theme", "theme.tokens"]);
    assert.equal(
      query.getDeclarationValue({
        layer: null,
        selector: "body",
        property: "margin",
      }),
      "1rem"
    );
    assert.equal(
      query.getDeclarationValue({
        layer: "reset",
        selector: "body",
        property: "margin",
      }),
      "0"
    );
    assert.equal(
      query.getDeclarationValue({
        layer: "theme.tokens",
        selector: ":root",
        property: "--space-md",
      }),
      "1rem"
    );
  });

  it("matches normalized selectors and values across unminified and minified CSS", () => {
    const source = `
      @layer reset, theme, utilities;
      @layer reset {
        *, *::before, *::after {
          box-sizing: border-box;
        }
      }
      @layer theme {
        :root {
          --space-xs: 0.25rem;
          --transition-duration: 0ms;
        }
        [data-theme=dark] {
          color-scheme: dark;
        }
      }
      @layer utilities {
        .outline {
          background-color: transparent;
          border-color: ButtonBorder;
        }
        .card {
          &:has(> img) {
            padding: 0;
          }
        }
      }
    `;

    for (const css of [source, minifyCss(source)]) {
      const query = queryStylesheet(css);

      assert.equal(
        query.hasDeclaration({
          layer: "reset",
          selector: "*::before",
          property: "box-sizing",
          value: "border-box",
        }),
        true
      );
      assert.equal(
        query.hasDeclaration({
          layer: "theme",
          selector: ":root",
          property: "--space-xs",
          value: "0.25rem",
        }),
        true
      );
      assert.equal(
        query.hasDeclaration({
          layer: "theme",
          selector: ":root",
          property: "--transition-duration",
          value: "0ms",
        }),
        true
      );
      assert.equal(
        query.hasDeclaration({
          layer: "theme",
          selector: '[data-theme="dark"]',
          property: "color-scheme",
          value: "dark",
        }),
        true
      );
      assert.equal(
        query.hasDeclaration({
          layer: "utilities",
          selector: ".outline",
          property: "background-color",
          value: "transparent",
        }),
        true
      );
      assert.equal(
        query.hasDeclaration({
          layer: "utilities",
          selector: ".outline",
          property: "border-color",
          value: "ButtonBorder",
        }),
        true
      );
      assert.equal(
        query.hasDeclaration({
          layer: "utilities",
          selector: "&:has(> img)",
          property: "padding",
          value: "0",
        }),
        true
      );
    }

    assert.equal(normalizeSelector("*::before"), ":before");
    assert.equal(normalizeDeclarationValue("--space-xs", "0.25rem"), ".25rem");
    assert.equal(
      normalizeDeclarationValue("background-color", "transparent"),
      "#0000"
    );
  });

  it("splits top-level selector lists without splitting commas inside pseudo-classes", () => {
    const query = queryStylesheet(`
      @layer base {
        img, picture, video {
          display: block;
        }
        :is(a, button):hover {
          color: var(--primary);
        }
      }
    `);

    const mediaRule = query.findRules({
      layer: "base",
      selector: "picture",
    })[0];
    assert.ok(mediaRule);
    assert.deepEqual(mediaRule.selectors, ["img", "picture", "video"]);

    const isRule = query.findRules({
      layer: "base",
      selector: ":is(a, button):hover",
    })[0];
    assert.ok(isRule);
    assert.equal(isRule.selectors.length, 1);
  });

  it("tracks enclosing at-rules including media, supports, container, and starting-style", () => {
    const query = queryStylesheet(`
      @layer theme {
        @media (prefers-reduced-motion: reduce) {
          :root { --transition-duration: 0ms; }
        }
        @media (forced-colors: active) {
          :root { --focus-ring-color: Highlight; }
        }
      }
      @layer components {
        @supports (display: grid) {
          .grid { display: grid; }
        }
        @container (min-width: 30rem) {
          .card { flex-direction: row; }
        }
        @starting-style {
          dialog[open] { opacity: 0; }
        }
      }
    `);

    assert.equal(
      query.hasDeclaration({
        layer: "theme",
        atRule: "prefers-reduced-motion: reduce",
        selector: ":root",
        property: "--transition-duration",
        value: "0ms",
      }),
      true
    );
    assert.equal(
      query.hasDeclaration({
        layer: "theme",
        atRule: /forced-colors:\s*active/,
        selector: ":root",
        property: "--focus-ring-color",
        value: "Highlight",
      }),
      true
    );
    assert.equal(
      query.hasDeclaration({
        layer: "components",
        atRule: /@supports/,
        selector: ".grid",
        property: "display",
        value: "grid",
      }),
      true
    );
    assert.equal(
      query.hasDeclaration({
        layer: "components",
        atRule: /@container/,
        selector: ".card",
        property: "flex-direction",
        value: "row",
      }),
      true
    );
    assert.equal(
      query.hasDeclaration({
        layer: "components",
        atRule: "@starting-style",
        selector: "dialog[open]",
        property: "opacity",
        value: "0",
      }),
      true
    );
  });

  it("tracks native nesting parentSelectors and nested-declarations rules", () => {
    const query = queryStylesheet(`
      @layer components {
        .card {
          padding: 1rem;
          &:hover {
            border-color: var(--primary);
          }
          display: flex;
        }
      }
    `);

    const nestedRule = query.findRules({
      layer: "components",
      selector: "&:hover",
    })[0];
    assert.ok(nestedRule);
    assert.deepEqual(nestedRule.parentSelectors, [[".card"]]);

    assert.equal(
      query.getDeclarationValue({
        layer: "components",
        selector: ".card",
        property: "padding",
      }),
      "1rem"
    );
    assert.equal(
      query.getDeclarationValue({
        layer: "components",
        selector: ".card",
        property: "display",
      }),
      "flex"
    );
  });

  it("preserves important flags and returns last declaration value in cascade order", () => {
    const query = queryStylesheet(`
      @layer components {
        .btn {
          padding: 0.5rem;
          padding: 1rem;
          color: red !important;
        }
      }
    `);

    assert.equal(
      query.getDeclarationValue({
        layer: "components",
        selector: ".btn",
        property: "padding",
      }),
      "1rem"
    );

    const colorDecls = query.findDeclarations({
      layer: "components",
      selector: ".btn",
      property: "color",
    });
    assert.equal(colorDecls.length, 1);
    assert.equal(colorDecls[0].important, true);
    assert.match(colorDecls[0].value, /red/i);
  });
});
