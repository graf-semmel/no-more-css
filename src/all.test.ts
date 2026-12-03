import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const SRC_DIR = path.dirname(fileURLToPath(import.meta.url));

describe("src/all.scss", () => {
  it("declares the expected cascade layer order", async () => {
    const content = await fs.readFile(path.join(SRC_DIR, "all.scss"), "utf8");
    assert.match(
      content,
      /@layer\s+reset,\s*theme,\s*base,\s*components,\s*utilities;/
    );
  });
});

describe("src/theme.css", () => {
  it("declares the @layer theme block", async () => {
    const content = await fs.readFile(path.join(SRC_DIR, "theme.css"), "utf8");
    assert.match(content, /@layer theme \{/);
    assert.match(content, /--primary:/);
  });
});

describe("src/base.css", () => {
  it("declares the @layer base block", async () => {
    const content = await fs.readFile(path.join(SRC_DIR, "base.css"), "utf8");
    assert.match(content, /@layer base \{/);
  });
});
