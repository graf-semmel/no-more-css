import assert from "node:assert/strict";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { ESLint } from "eslint";

const SRC_DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(SRC_DIR, "..");
const CONFIG_PATH = path.join(ROOT_DIR, "eslint.config.mjs");

function createCssLinter(): ESLint {
  return new ESLint({
    cwd: ROOT_DIR,
    overrideConfigFile: CONFIG_PATH,
  });
}

describe("Baseline 2024 CSS ESLint configuration", () => {
  it("rejects non-Baseline / post-2024 CSS rules via css/use-baseline", async () => {
    const eslint = createCssLinter();
    const [result] = await eslint.lintText(
      "textarea { field-sizing: content; }\n",
      { filePath: path.join(ROOT_DIR, "src", "synthetic-baseline.css") }
    );

    assert.ok(result, "expected lint result for synthetic CSS");
    assert.ok(
      result.messages.some(
        (message) =>
          message.ruleId === "css/use-baseline" && message.severity === 2
      ),
      `expected css/use-baseline error, got: ${JSON.stringify(result.messages)}`
    );
  });

  it("allows @supports-guarded progressive enhancement", async () => {
    const eslint = createCssLinter();
    const [result] = await eslint.lintText(
      "@supports (field-sizing: content) {\n  textarea {\n    field-sizing: content;\n  }\n}\n",
      { filePath: path.join(ROOT_DIR, "src", "synthetic-supports.css") }
    );

    assert.ok(result, "expected lint result for @supports CSS");
    assert.deepEqual(
      result.messages,
      [],
      `expected @supports-guarded block to pass, got: ${JSON.stringify(result.messages)}`
    );
  });

  it("rejects invalid CSS properties via css/no-invalid-properties", async () => {
    const eslint = createCssLinter();
    const [result] = await eslint.lintText(
      "p { not-a-real-property: 1rem; }\n",
      { filePath: path.join(ROOT_DIR, "src", "synthetic-invalid-prop.css") }
    );

    assert.ok(result, "expected lint result for invalid property CSS");
    assert.ok(
      result.messages.some(
        (message) =>
          message.ruleId === "css/no-invalid-properties" &&
          message.severity === 2
      ),
      `expected css/no-invalid-properties error, got: ${JSON.stringify(result.messages)}`
    );
  });

  it("rejects unmatchable selectors via css/no-unmatchable-selectors", async () => {
    const eslint = createCssLinter();
    const [result] = await eslint.lintText(
      "li:nth-child(0n) { color: red; }\n",
      { filePath: path.join(ROOT_DIR, "src", "synthetic-unmatchable.css") }
    );

    assert.ok(result, "expected lint result for unmatchable selector CSS");
    assert.ok(
      result.messages.some(
        (message) =>
          message.ruleId === "css/no-unmatchable-selectors" &&
          message.severity === 2
      ),
      `expected css/no-unmatchable-selectors error, got: ${JSON.stringify(result.messages)}`
    );
  });

  it("scopes linting strictly to repository CSS and ignores JS/TS and build outputs", async () => {
    const eslint = createCssLinter();

    assert.equal(
      await eslint.isPathIgnored(path.join(ROOT_DIR, "src", "build-css.ts")),
      true,
      "TypeScript files must stay on oxlint, not ESLint"
    );
    assert.equal(
      await eslint.isPathIgnored(path.join(ROOT_DIR, "dist", "core.css")),
      true,
      "dist/ build artifacts must be ignored by CSS lint"
    );
    assert.equal(
      await eslint.isPathIgnored(
        path.join(ROOT_DIR, "docs", "dist", "index.css")
      ),
      true,
      "docs/dist/ build artifacts must be ignored by CSS lint"
    );
    assert.equal(
      await eslint.isPathIgnored(
        path.join(ROOT_DIR, "src", "core", "theme.css")
      ),
      false,
      "src/**/*.css files must be linted"
    );
    assert.equal(
      await eslint.isPathIgnored(
        path.join(ROOT_DIR, "docs", "src", "index.css")
      ),
      false,
      "docs/**/*.css files must be linted"
    );
  });
});
