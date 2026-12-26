import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import {
  analyzeStylesheet,
  assertCanonicalLayerHeader,
  assertCanonicalLayerOrder,
  assertNoAtProperty,
  assertNoDuplicateDeclarations,
  assertNoHyphenlessCustomTags,
  assertNoImportant,
  assertNoUnlayeredRules,
  assertStylesheetContract,
  assertZeroJsRuntime,
} from "./stylesheet-contract.ts";

describe("stylesheet contract harness", () => {
  it("accepts canonical layer header and valid layered CSS", () => {
    const css = `
      @layer reset, theme, base, layout, components, utilities;

      @layer theme {
        :root {
          --primary: oklch(0.55 0.2 260);
        }
      }

      @layer components {
        .card {
          /* Mentioning !important inside a comment is allowed. */
          display: flex;

          &:has(> img) {
            padding: 0;
          }
        }

        my-widget {
          display: block;
        }
      }
    `;

    assert.doesNotThrow(() =>
      assertStylesheetContract(css, { label: "valid.css", requireHeader: true })
    );
  });

  it("accepts LightningCSS-optimized layer order when header check is disabled", () => {
    const optimized = `
      @layer reset;
      @layer theme { :root { --blue-500: oklch(64% .23 260); } }
      @layer base, layout, components, utilities;
    `;

    assert.doesNotThrow(() => assertCanonicalLayerOrder(optimized));
    assert.doesNotThrow(() =>
      assertStylesheetContract(optimized, {
        label: "colors.min.css",
        requireHeader: false,
      })
    );
  });

  it("rejects missing header, wrong layer order, and unknown layer names", () => {
    assert.throws(() =>
      assertCanonicalLayerHeader("@layer theme { :root { --a: 1; } }")
    );
    assert.throws(() =>
      assertCanonicalLayerOrder(
        "@layer reset, theme, components, base, layout, utilities;"
      )
    );
    assert.throws(() =>
      assertCanonicalLayerOrder(
        "@layer reset, theme, base, layout, components, utilities, extra;"
      )
    );
  });

  it("rejects unlayered top-level rules while allowing @import and @layer", () => {
    assert.doesNotThrow(() =>
      assertNoUnlayeredRules(`
        @layer reset, theme, base, layout, components, utilities;
        @import "./core.css";
        @layer base { body { margin: 0; } }
      `)
    );

    assert.throws(() =>
      assertNoUnlayeredRules(`
        @layer reset, theme, base, layout, components, utilities;
        body { margin: 0; }
      `)
    );

    assert.throws(() =>
      assertNoUnlayeredRules(`
        @layer reset, theme, base, layout, components, utilities;
        @media (min-width: 40rem) { .card { padding: 2rem; } }
      `)
    );
  });

  it("rejects !important in top-level, nested, and @media rules", () => {
    assert.throws(() =>
      assertNoImportant(`
        @layer base {
          body { margin: 0 !important; }
        }
      `)
    );

    assert.throws(() =>
      assertNoImportant(`
        @layer components {
          .card {
            &:has(> img) {
              padding: 0 !important;
            }
          }
        }
      `)
    );

    assert.throws(() =>
      assertNoImportant(`
        @layer components {
          @media (min-width: 40rem) {
            .card {
              gap: 1rem !important;
            }
          }
        }
      `)
    );

    assert.throws(() =>
      assertNoImportant(`
        @layer components {
          dialog {
            opacity: 1;
            @starting-style {
              opacity: 0 !important;
            }
          }
        }
      `)
    );

    assert.throws(() =>
      assertNoImportant(`
        @layer components {
          .card {
            &:hover {
              color: red;
            }
            gap: 1rem !important;
          }
        }
      `)
    );

    assert.throws(() =>
      assertNoImportant(`
        @layer components {
          .card {
            @media (min-width: 40rem) {
              gap: 2rem !important;
            }
          }
        }
      `)
    );
  });

  it("rejects LightningCSS warnings during contract analysis", () => {
    assert.throws(
      () =>
        analyzeStylesheet(
          "@layer base { ::bogus-pseudo { color: red; } }",
          "warn-contract.css"
        ),
      /warn-contract\.css:.*bogus-pseudo/
    );
  });

  it("rejects duplicate declarations within a block while allowing vendor prefixes and nested overrides", () => {
    assert.throws(() =>
      assertNoDuplicateDeclarations(`
        @layer components {
          .card {
            color: red;
            color: blue;
          }
        }
      `)
    );

    assert.throws(() =>
      assertNoDuplicateDeclarations(`
        @layer theme {
          :root {
            --surface: white;
            --surface: black;
          }
        }
      `)
    );

    assert.throws(() =>
      assertNoDuplicateDeclarations(`
        @layer components {
          .card {
            color: red;
            color: blue !important;
          }
        }
      `)
    );

    assert.throws(() =>
      assertNoDuplicateDeclarations(`
        @layer components {
          dialog {
            @starting-style {
              opacity: 0;
              opacity: 0.5;
            }
          }
        }
      `)
    );

    assert.throws(() =>
      assertNoDuplicateDeclarations(`
        @layer components {
          .card {
            &:hover {
              color: red;
            }
            gap: 1rem;
            gap: 2rem;
          }
        }
      `)
    );

    assert.throws(() =>
      assertNoDuplicateDeclarations(`
        @layer components {
          @keyframes fade {
            from {
              opacity: 0;
              opacity: 0.2;
            }
          }
        }
      `)
    );

    assert.throws(() =>
      assertNoDuplicateDeclarations(`
        @layer components {
          .motion {
            -webkit-transform: var(--t);
            -webkit-transform: var(--t);
          }
        }
      `)
    );

    assert.doesNotThrow(() =>
      assertNoDuplicateDeclarations(`
        @layer components {
          .glass {
            -webkit-backdrop-filter: blur(8px);
            backdrop-filter: blur(8px);
            -webkit-transform: var(--t);
            transform: var(--t);
            color: red;
            &:hover {
              color: blue;
            }
          }
        }
      `)
    );
  });

  it("rejects hyphen-less custom HTML tags including nested and pseudo-class selectors", () => {
    for (const css of [
      `@layer utilities { row { display: flex; } }`,
      `@layer components { card, badge { display: block; } }`,
      `@layer components { .card { &:has(> badge) { padding: 0; } } }`,
      `@layer components { .card :is(row, .ok) { display: flex; } }`,
    ]) {
      assert.throws(() => assertNoHyphenlessCustomTags(css));
    }

    assert.doesNotThrow(() =>
      assertNoHyphenlessCustomTags(`
        @layer base {
          header, main, footer, dialog, details, summary, svg, path {
            display: block;
          }
          my-element {
            display: block;
          }
        }
      `)
    );
  });

  it("rejects global @property rules at top level and inside @layer", () => {
    const topLevel = `
      @layer reset, theme, base, layout, components, utilities;
      @property --font-size {
        syntax: "<length>";
        inherits: false;
        initial-value: 1rem;
      }
    `;
    assert.throws(() => assertNoAtProperty(topLevel));
    assert.throws(() =>
      assertStylesheetContract(topLevel, { requireHeader: true })
    );

    const layered = `
      @layer reset, theme, base, layout, components, utilities;
      @layer components {
        @property --height {
          syntax: "<length>";
          inherits: false;
          initial-value: 2rem;
        }
      }
    `;
    assert.throws(() => assertNoAtProperty(layered));
    assert.throws(() =>
      assertStylesheetContract(layered, { requireHeader: true })
    );
  });

  it("enforces zero JS runtime in package exports and dist directory", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "no-more-css-js-"));
    try {
      await fs.writeFile(path.join(tmpDir, "index.min.css"), "", "utf8");
      assert.doesNotThrow(() =>
        assertZeroJsRuntime(
          {
            main: "./dist/index.min.css",
            exports: {
              ".": "./dist/index.min.css",
              "./core": "./dist/core.min.css",
            },
          },
          tmpDir
        )
      );

      assert.throws(() =>
        assertZeroJsRuntime(
          {
            main: "./dist/index.js",
            exports: { ".": "./dist/index.min.css" },
          },
          tmpDir
        )
      );

      await fs.writeFile(path.join(tmpDir, "runtime.js"), "", "utf8");
      assert.throws(() =>
        assertZeroJsRuntime(
          { exports: { ".": "./dist/index.min.css" } },
          tmpDir
        )
      );
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });
});
