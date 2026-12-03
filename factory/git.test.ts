import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { linkWorktreeDependencies } from "./git.ts";

async function seedSourceDependencies(repoRoot: string): Promise<void> {
  const pkgDir = path.join(repoRoot, "node_modules", "pkg");
  const binDir = path.join(repoRoot, "node_modules", ".bin");
  const docsModDir = path.join(repoRoot, "docs", "node_modules", "astro");

  await fs.mkdir(pkgDir, { recursive: true });
  await fs.mkdir(binDir, { recursive: true });
  await fs.mkdir(docsModDir, { recursive: true });

  const cliPath = path.join(pkgDir, "cli.js");
  await fs.writeFile(cliPath, "#!/usr/bin/env node\nconsole.log('ok');\n");
  await fs.chmod(cliPath, 0o755);
  await fs.symlink("../pkg/cli.js", path.join(binDir, "tool"));
  await fs.writeFile(path.join(docsModDir, "index.js"), "export default 1;\n");
}

describe("linkWorktreeDependencies", () => {
  it("clones dependencies as real directories on darwin without symlinks escaping the worktree", async () => {
    const tempDir = await fs.mkdtemp(
      path.join(os.tmpdir(), "factory-git-darwin-")
    );
    try {
      const repoRoot = path.join(tempDir, "repo");
      const worktreePath = path.join(tempDir, "worktree");
      await fs.mkdir(worktreePath, { recursive: true });
      await seedSourceDependencies(repoRoot);

      const clonedPairs: Array<{ source: string; target: string }> = [];
      await linkWorktreeDependencies(repoRoot, worktreePath, {
        platform: "darwin",
        cloneDirectory: async (sourcePath, targetPath) => {
          clonedPairs.push({ source: sourcePath, target: targetPath });
          await fs.cp(sourcePath, targetPath, {
            recursive: true,
            verbatimSymlinks: true,
          });
        },
      });

      assert.deepEqual(clonedPairs, [
        {
          source: path.join(repoRoot, "node_modules"),
          target: path.join(worktreePath, "node_modules"),
        },
        {
          source: path.join(repoRoot, "docs", "node_modules"),
          target: path.join(worktreePath, "docs", "node_modules"),
        },
      ]);

      const rootModulesStat = await fs.lstat(
        path.join(worktreePath, "node_modules")
      );
      const docsModulesStat = await fs.lstat(
        path.join(worktreePath, "docs", "node_modules")
      );
      assert.equal(rootModulesStat.isDirectory(), true);
      assert.equal(rootModulesStat.isSymbolicLink(), false);
      assert.equal(docsModulesStat.isDirectory(), true);
      assert.equal(docsModulesStat.isSymbolicLink(), false);

      if (process.platform === "darwin") {
        const realWorktreePath = path.join(tempDir, "worktree-apfs");
        await fs.mkdir(realWorktreePath, { recursive: true });
        await linkWorktreeDependencies(repoRoot, realWorktreePath);

        const apfsModulesStat = await fs.lstat(
          path.join(realWorktreePath, "node_modules")
        );
        const apfsDocsStat = await fs.lstat(
          path.join(realWorktreePath, "docs", "node_modules")
        );
        assert.equal(apfsModulesStat.isDirectory(), true);
        assert.equal(apfsModulesStat.isSymbolicLink(), false);
        assert.equal(apfsDocsStat.isDirectory(), true);
        assert.equal(apfsDocsStat.isSymbolicLink(), false);

        const copiedCliStat = await fs.stat(
          path.join(realWorktreePath, "node_modules", "pkg", "cli.js")
        );
        assert.notEqual(copiedCliStat.mode & 0o111, 0);

        const binTarget = await fs.readlink(
          path.join(realWorktreePath, "node_modules", ".bin", "tool")
        );
        assert.equal(binTarget, "../pkg/cli.js");
      }
    } finally {
      await fs.rm(tempDir, { recursive: true, force: true });
    }
  });

  it("removes partial clone directories and falls back to symlinks if darwin cloning fails", async () => {
    const tempDir = await fs.mkdtemp(
      path.join(os.tmpdir(), "factory-git-fallback-")
    );
    try {
      const repoRoot = path.join(tempDir, "repo");
      const worktreePath = path.join(tempDir, "worktree");
      await fs.mkdir(worktreePath, { recursive: true });
      await seedSourceDependencies(repoRoot);

      await linkWorktreeDependencies(repoRoot, worktreePath, {
        platform: "darwin",
        cloneDirectory: async (_sourcePath, targetPath) => {
          await fs.mkdir(path.join(targetPath, "partial"), { recursive: true });
          await fs.writeFile(path.join(targetPath, "partial", "junk"), "x");
          throw new Error("cp failed");
        },
      });

      const rootLinkStat = await fs.lstat(
        path.join(worktreePath, "node_modules")
      );
      const docsLinkStat = await fs.lstat(
        path.join(worktreePath, "docs", "node_modules")
      );
      assert.equal(rootLinkStat.isSymbolicLink(), true);
      assert.equal(docsLinkStat.isSymbolicLink(), true);
      assert.equal(
        await fs.readlink(path.join(worktreePath, "node_modules")),
        path.join(repoRoot, "node_modules")
      );
      assert.equal(
        await fs.readlink(path.join(worktreePath, "docs", "node_modules")),
        path.join(repoRoot, "docs", "node_modules")
      );
    } finally {
      await fs.rm(tempDir, { recursive: true, force: true });
    }
  });

  it("creates symlinks on non-darwin platforms without invoking cloneDirectory", async () => {
    const tempDir = await fs.mkdtemp(
      path.join(os.tmpdir(), "factory-git-linux-")
    );
    try {
      const repoRoot = path.join(tempDir, "repo");
      const worktreePath = path.join(tempDir, "worktree");
      await fs.mkdir(worktreePath, { recursive: true });
      await seedSourceDependencies(repoRoot);

      let cloneCalls = 0;
      await linkWorktreeDependencies(repoRoot, worktreePath, {
        platform: "linux",
        cloneDirectory: async () => {
          cloneCalls += 1;
        },
      });

      assert.equal(cloneCalls, 0);
      assert.equal(
        (
          await fs.lstat(path.join(worktreePath, "node_modules"))
        ).isSymbolicLink(),
        true
      );
      assert.equal(
        await fs.readlink(path.join(worktreePath, "node_modules")),
        path.join(repoRoot, "node_modules")
      );
    } finally {
      await fs.rm(tempDir, { recursive: true, force: true });
    }
  });

  it("skips missing source dependencies and existing target dependencies", async () => {
    const tempDir = await fs.mkdtemp(
      path.join(os.tmpdir(), "factory-git-skip-")
    );
    try {
      const repoRoot = path.join(tempDir, "repo");
      const worktreePath = path.join(tempDir, "worktree");
      await fs.mkdir(path.join(repoRoot, "node_modules"), { recursive: true });
      await fs.mkdir(path.join(worktreePath, "node_modules"), {
        recursive: true,
      });
      await fs.writeFile(
        path.join(worktreePath, "node_modules", "keep.txt"),
        "keep"
      );

      let cloneCalls = 0;
      await linkWorktreeDependencies(repoRoot, worktreePath, {
        platform: "darwin",
        cloneDirectory: async () => {
          cloneCalls += 1;
        },
      });

      assert.equal(cloneCalls, 0);
      assert.equal(
        await fs.readFile(
          path.join(worktreePath, "node_modules", "keep.txt"),
          "utf8"
        ),
        "keep"
      );
      await assert.rejects(
        fs.lstat(path.join(worktreePath, "docs", "node_modules"))
      );
    } finally {
      await fs.rm(tempDir, { recursive: true, force: true });
    }
  });
});
