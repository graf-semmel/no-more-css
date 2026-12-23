import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
  checkInstalledSync,
  deriveWorktreeSlug,
  verifyDirectoryDeps,
} from "../scripts/worktree.ts";

const SRC_DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(SRC_DIR, "..");

describe("worktree bootstrap helpers", () => {
  it("derives safe slugs and rejects reserved or invalid branch names", () => {
    assert.equal(
      deriveWorktreeSlug("feat/04-core-elements"),
      "feat-04-core-elements"
    );
    assert.equal(
      deriveWorktreeSlug("chore/retro-dx-and-css-query"),
      "chore-retro-dx-and-css-query"
    );
    assert.equal(deriveWorktreeSlug("fix-123"), "fix-123");

    for (const invalid of [
      "",
      "   ",
      "main",
      "master",
      "../escape",
      "feat/../escape",
      "/leading-slash",
      "trailing-slash/",
      "has spaces",
      "bad$name",
    ]) {
      assert.throws(
        () => deriveWorktreeSlug(invalid),
        `expected reject: ${invalid}`
      );
    }
  });

  it("checks lockfile sync ignoring optional and devOptional packages", () => {
    const lockfile = {
      packages: {
        "": { version: "1.0.0" },
        "node_modules/lightningcss": {
          version: "1.33.0",
          integrity: "sha512-abc",
        },
        "node_modules/fsevents": {
          version: "2.3.3",
          optional: true,
        },
        "node_modules/optional-dev": {
          version: "1.0.0",
          devOptional: true,
        },
      },
    };

    assert.deepEqual(
      checkInstalledSync(lockfile, {
        packages: {
          "node_modules/lightningcss": {
            version: "1.33.0",
            integrity: "sha512-abc",
          },
        },
      }),
      { ok: true }
    );

    const missing = checkInstalledSync(lockfile, { packages: {} });
    assert.equal(missing.ok, false);
    assert.match(missing.reason ?? "", /missing installed package/);

    const versionMismatch = checkInstalledSync(lockfile, {
      packages: {
        "node_modules/lightningcss": {
          version: "1.32.0",
          integrity: "sha512-abc",
        },
      },
    });
    assert.equal(versionMismatch.ok, false);
    assert.match(versionMismatch.reason ?? "", /version mismatch/);

    const integrityMismatch = checkInstalledSync(lockfile, {
      packages: {
        "node_modules/lightningcss": {
          version: "1.33.0",
          integrity: "sha512-xyz",
        },
      },
    });
    assert.equal(integrityMismatch.ok, false);
    assert.match(integrityMismatch.reason ?? "", /integrity mismatch/);
  });

  it("verifies directory dependencies in temp dirs and in the repo", async () => {
    const tmpDir = await fs.mkdtemp(
      path.join(os.tmpdir(), "no-more-css-worktree-")
    );
    try {
      const lock = {
        packages: {
          "": { version: "1.0.0" },
          "node_modules/example": {
            version: "1.0.0",
            integrity: "sha512-one",
          },
        },
      };
      await fs.writeFile(
        path.join(tmpDir, "package-lock.json"),
        JSON.stringify(lock),
        "utf8"
      );

      assert.equal(verifyDirectoryDeps(tmpDir).ok, false);

      await fs.mkdir(path.join(tmpDir, "node_modules"), { recursive: true });
      await fs.writeFile(
        path.join(tmpDir, "node_modules", ".package-lock.json"),
        JSON.stringify({
          packages: {
            "node_modules/example": {
              version: "0.9.0",
              integrity: "sha512-one",
            },
          },
        }),
        "utf8"
      );
      assert.equal(verifyDirectoryDeps(tmpDir).ok, false);

      await fs.writeFile(
        path.join(tmpDir, "node_modules", ".package-lock.json"),
        JSON.stringify({
          packages: {
            "node_modules/example": {
              version: "1.0.0",
              integrity: "sha512-one",
            },
          },
        }),
        "utf8"
      );
      assert.deepEqual(verifyDirectoryDeps(tmpDir), { ok: true });
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }

    assert.deepEqual(verifyDirectoryDeps(ROOT_DIR), { ok: true });
    assert.deepEqual(verifyDirectoryDeps(path.join(ROOT_DIR, "docs")), {
      ok: true,
    });
  });
});
