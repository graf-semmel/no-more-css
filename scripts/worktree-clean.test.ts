import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const SCRIPT_PATH = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "worktree-clean.sh"
);

interface TempFixture {
  tmpDir: string;
  originDir: string;
  repoDir: string;
  cleanup: () => Promise<void>;
}

interface CmdResult {
  status: number;
  stdout: string;
  stderr: string;
}

function runGit(cwd: string, args: string[]): string {
  return execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

function runClean(cwd: string, args: string[] = []): CmdResult {
  try {
    const stdout = execFileSync("bash", [SCRIPT_PATH, ...args], {
      cwd,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
    return { status: 0, stdout, stderr: "" };
  } catch (error) {
    const err = error as {
      status?: number;
      stdout?: string | Buffer;
      stderr?: string | Buffer;
    };
    return {
      status: err.status ?? 1,
      stdout: String(err.stdout ?? ""),
      stderr: String(err.stderr ?? ""),
    };
  }
}

async function createTempRepo(): Promise<TempFixture> {
  const tmpDir = await fs.mkdtemp(
    path.join(os.tmpdir(), "no-more-css-wt-clean-")
  );
  const originDir = path.join(tmpDir, "origin.git");
  const repoDir = path.join(tmpDir, "repo");

  runGit(tmpDir, ["init", "--bare", "-b", "main", originDir]);
  runGit(tmpDir, ["init", "-b", "main", repoDir]);
  runGit(repoDir, ["config", "user.name", "Test User"]);
  runGit(repoDir, ["config", "user.email", "test@example.com"]);
  runGit(repoDir, ["remote", "add", "origin", originDir]);

  await fs.writeFile(path.join(repoDir, ".gitignore"), "node_modules\n");
  await fs.writeFile(path.join(repoDir, "README.md"), "# test\n");
  runGit(repoDir, ["add", ".gitignore", "README.md"]);
  runGit(repoDir, ["commit", "-m", "init"]);
  runGit(repoDir, ["push", "-u", "origin", "main"]);

  return {
    tmpDir,
    originDir,
    repoDir,
    cleanup: async () => {
      await fs.rm(tmpDir, { recursive: true, force: true });
    },
  };
}

function addWorktree(
  repoDir: string,
  branch: string,
  slug = branch.replaceAll("/", "-")
): string {
  const wtDir = path.join(repoDir, ".worktrees", slug);
  runGit(repoDir, ["worktree", "add", "-b", branch, wtDir, "main"]);
  return wtDir;
}

function branchExists(repoDir: string, branch: string): boolean {
  try {
    runGit(repoDir, [
      "show-ref",
      "--verify",
      "--quiet",
      `refs/heads/${branch}`,
    ]);
    return true;
  } catch {
    return false;
  }
}

async function pathExists(target: string): Promise<boolean> {
  try {
    await fs.access(target);
    return true;
  } catch {
    return false;
  }
}

describe("scripts/worktree-clean.sh", () => {
  it("prunes stale prunable metadata and respects --dry-run", async () => {
    const fixture = await createTempRepo();
    try {
      const wtDir = addWorktree(fixture.repoDir, "chore/stale");
      await fs.rm(wtDir, { recursive: true, force: true });

      const dryRun = runClean(fixture.repoDir, ["--dry-run"]);
      assert.equal(dryRun.status, 0, dryRun.stderr);
      assert.match(dryRun.stdout, /\[dry-run\]/);
      assert.match(
        runGit(fixture.repoDir, ["worktree", "list", "--porcelain"]),
        /chore-stale/
      );

      const live = runClean(fixture.repoDir);
      assert.equal(live.status, 0, live.stderr);
      assert.doesNotMatch(
        runGit(fixture.repoDir, ["worktree", "list", "--porcelain"]),
        /chore-stale/
      );
      assert.equal(branchExists(fixture.repoDir, "chore/stale"), true);
    } finally {
      await fixture.cleanup();
    }
  });

  it("removes a clean merged worktree with gitignored node_modules and deletes its branch", async () => {
    const fixture = await createTempRepo();
    try {
      const wtDir = addWorktree(fixture.repoDir, "feat/merged");
      await fs.writeFile(path.join(wtDir, "merged.txt"), "hello\n");
      runGit(wtDir, ["add", "merged.txt"]);
      runGit(wtDir, ["commit", "-m", "feat: merged"]);
      await fs.mkdir(path.join(wtDir, "node_modules", "pkg"), {
        recursive: true,
      });
      await fs.writeFile(
        path.join(wtDir, "node_modules", "pkg", "index.js"),
        "export default 1;\n"
      );

      runGit(fixture.repoDir, [
        "merge",
        "--no-ff",
        "-m",
        "merge",
        "feat/merged",
      ]);

      const result = runClean(fixture.repoDir);
      assert.equal(result.status, 0, result.stderr);
      assert.match(result.stdout, /Removed worktree.*feat\/merged.*\[merged\]/);
      assert.equal(await pathExists(wtDir), false);
      assert.equal(branchExists(fixture.repoDir, "feat/merged"), false);
    } finally {
      await fixture.cleanup();
    }
  });

  it("removes a clean squash-merged worktree and deletes its branch", async () => {
    const fixture = await createTempRepo();
    try {
      const wtDir = addWorktree(fixture.repoDir, "feat/squashed");
      await fs.writeFile(path.join(wtDir, "a.txt"), "one\n");
      runGit(wtDir, ["add", "a.txt"]);
      runGit(wtDir, ["commit", "-m", "part 1"]);
      await fs.writeFile(path.join(wtDir, "b.txt"), "two\n");
      runGit(wtDir, ["add", "b.txt"]);
      runGit(wtDir, ["commit", "-m", "part 2"]);

      runGit(fixture.repoDir, ["merge", "--squash", "feat/squashed"]);
      runGit(fixture.repoDir, ["commit", "-m", "feat: squashed (#1)"]);

      const result = runClean(fixture.repoDir);
      assert.equal(result.status, 0, result.stderr);
      assert.match(
        result.stdout,
        /Removed worktree.*feat\/squashed.*\[squash-merged\]/
      );
      assert.equal(await pathExists(wtDir), false);
      assert.equal(branchExists(fixture.repoDir, "feat/squashed"), false);
    } finally {
      await fixture.cleanup();
    }
  });

  it("removes a clean worktree whose remote branch is gone when using --fetch", async () => {
    const fixture = await createTempRepo();
    try {
      const wtDir = addWorktree(fixture.repoDir, "feat/gone");
      await fs.writeFile(path.join(wtDir, "gone.txt"), "bye\n");
      runGit(wtDir, ["add", "gone.txt"]);
      runGit(wtDir, ["commit", "-m", "feat: gone"]);
      runGit(wtDir, ["push", "-u", "origin", "feat/gone"]);
      runGit(fixture.originDir, ["branch", "-D", "feat/gone"]);

      const result = runClean(fixture.repoDir, ["--fetch"]);
      assert.equal(result.status, 0, result.stderr);
      assert.match(
        result.stdout,
        /Removed worktree.*feat\/gone.*\[remote gone\]/
      );
      assert.equal(await pathExists(wtDir), false);
      assert.equal(branchExists(fixture.repoDir, "feat/gone"), false);
    } finally {
      await fixture.cleanup();
    }
  });

  it("keeps active unmerged worktrees and their branches untouched", async () => {
    const fixture = await createTempRepo();
    try {
      const wtDir = addWorktree(fixture.repoDir, "feat/active");
      await fs.writeFile(path.join(wtDir, "wip.txt"), "wip\n");
      runGit(wtDir, ["add", "wip.txt"]);
      runGit(wtDir, ["commit", "-m", "wip"]);

      const result = runClean(fixture.repoDir);
      assert.equal(result.status, 0, result.stderr);
      assert.match(result.stdout, /No obsolete worktrees found\./);
      assert.equal(await pathExists(wtDir), true);
      assert.equal(branchExists(fixture.repoDir, "feat/active"), true);
    } finally {
      await fixture.cleanup();
    }
  });

  it("skips dirty merged worktrees by default and removes them with --force", async () => {
    const fixture = await createTempRepo();
    try {
      const wtDir = addWorktree(fixture.repoDir, "feat/dirty-merged");
      await fs.writeFile(path.join(wtDir, "clean.txt"), "ok\n");
      runGit(wtDir, ["add", "clean.txt"]);
      runGit(wtDir, ["commit", "-m", "feat: dirty-merged"]);
      runGit(fixture.repoDir, [
        "merge",
        "--no-ff",
        "-m",
        "merge",
        "feat/dirty-merged",
      ]);
      await fs.writeFile(path.join(wtDir, "untracked.txt"), "dirty\n");

      const first = runClean(fixture.repoDir);
      assert.equal(first.status, 0, first.stderr);
      assert.match(first.stdout, /Skipped.*feat\/dirty-merged.*dirty/);
      assert.equal(await pathExists(wtDir), true);
      assert.equal(branchExists(fixture.repoDir, "feat/dirty-merged"), true);

      const forced = runClean(fixture.repoDir, ["--force"]);
      assert.equal(forced.status, 0, forced.stderr);
      assert.match(forced.stdout, /Removed worktree.*feat\/dirty-merged/);
      assert.equal(await pathExists(wtDir), false);
      assert.equal(branchExists(fixture.repoDir, "feat/dirty-merged"), false);
    } finally {
      await fixture.cleanup();
    }
  });

  it("skips locked merged worktrees even with --force", async () => {
    const fixture = await createTempRepo();
    try {
      const wtDir = addWorktree(fixture.repoDir, "feat/locked-merged");
      await fs.writeFile(path.join(wtDir, "locked.txt"), "ok\n");
      runGit(wtDir, ["add", "locked.txt"]);
      runGit(wtDir, ["commit", "-m", "feat: locked-merged"]);
      runGit(fixture.repoDir, [
        "merge",
        "--no-ff",
        "-m",
        "merge",
        "feat/locked-merged",
      ]);
      runGit(fixture.repoDir, ["worktree", "lock", wtDir]);

      const result = runClean(fixture.repoDir, ["--force"]);
      assert.equal(result.status, 0, result.stderr);
      assert.match(result.stdout, /Skipped.*feat\/locked-merged.*locked/);
      assert.equal(await pathExists(wtDir), true);
      assert.equal(branchExists(fixture.repoDir, "feat/locked-merged"), true);
    } finally {
      await fixture.cleanup();
    }
  });

  it("leaves worktrees, metadata, and branches untouched under --dry-run", async () => {
    const fixture = await createTempRepo();
    try {
      const wtDir = addWorktree(fixture.repoDir, "feat/dry-merged");
      await fs.writeFile(path.join(wtDir, "dry.txt"), "ok\n");
      runGit(wtDir, ["add", "dry.txt"]);
      runGit(wtDir, ["commit", "-m", "feat: dry-merged"]);
      runGit(fixture.repoDir, [
        "merge",
        "--no-ff",
        "-m",
        "merge",
        "feat/dry-merged",
      ]);

      const result = runClean(fixture.repoDir, ["--dry-run"]);
      assert.equal(result.status, 0, result.stderr);
      assert.match(
        result.stdout,
        /\[dry-run\] Would remove worktree.*feat\/dry-merged/
      );
      assert.match(
        result.stdout,
        /\[dry-run\] Would delete branch feat\/dry-merged/
      );
      assert.equal(await pathExists(wtDir), true);
      assert.equal(branchExists(fixture.repoDir, "feat/dry-merged"), true);
    } finally {
      await fixture.cleanup();
    }
  });

  it("supports targeted removal while protecting main, current worktree, and unmerged branches", async () => {
    const fixture = await createTempRepo();
    try {
      const wtDir = addWorktree(fixture.repoDir, "feat/unmerged-target");
      await fs.writeFile(path.join(wtDir, "u.txt"), "unmerged\n");
      runGit(wtDir, ["add", "u.txt"]);
      runGit(wtDir, ["commit", "-m", "unmerged"]);

      const refuseMain = runClean(fixture.repoDir, ["main"]);
      assert.notEqual(refuseMain.status, 0);
      assert.match(refuseMain.stderr, /refusing to remove/i);

      const refuseCurrent = runClean(wtDir, ["feat/unmerged-target"]);
      assert.notEqual(refuseCurrent.status, 0);
      assert.match(refuseCurrent.stderr, /current worktree/i);

      const removeTarget = runClean(fixture.repoDir, ["feat/unmerged-target"]);
      assert.equal(removeTarget.status, 0, removeTarget.stderr);
      assert.match(
        removeTarget.stdout,
        /Removed worktree.*feat\/unmerged-target/
      );
      assert.match(
        removeTarget.stdout,
        /Kept unmerged branch feat\/unmerged-target/
      );
      assert.equal(await pathExists(wtDir), false);
      assert.equal(branchExists(fixture.repoDir, "feat/unmerged-target"), true);
    } finally {
      await fixture.cleanup();
    }
  });

  it("deletes branches merged into a non-HEAD --base ref cleanly across multiple targets", async () => {
    const fixture = await createTempRepo();
    try {
      const intDir = addWorktree(fixture.repoDir, "feat/integration");
      await fs.writeFile(path.join(intDir, "base.txt"), "base\n");
      runGit(intDir, ["add", "base.txt"]);
      runGit(intDir, ["commit", "-m", "integration base"]);

      const t1Dir = path.join(fixture.repoDir, ".worktrees", "feat-t1");
      const t2Dir = path.join(fixture.repoDir, ".worktrees", "feat-t2");
      runGit(fixture.repoDir, [
        "worktree",
        "add",
        "-b",
        "feat/t1",
        t1Dir,
        "feat/integration",
      ]);
      await fs.writeFile(path.join(t1Dir, "t1.txt"), "one\n");
      runGit(t1Dir, ["add", "t1.txt"]);
      runGit(t1Dir, ["commit", "-m", "t1"]);
      runGit(intDir, ["merge", "--no-ff", "-m", "merge t1", "feat/t1"]);

      runGit(fixture.repoDir, [
        "worktree",
        "add",
        "-b",
        "feat/t2",
        t2Dir,
        "feat/integration",
      ]);
      await fs.writeFile(path.join(t2Dir, "t2.txt"), "two\n");
      runGit(t2Dir, ["add", "t2.txt"]);
      runGit(t2Dir, ["commit", "-m", "t2"]);
      runGit(intDir, ["merge", "--no-ff", "-m", "merge t2", "feat/t2"]);

      const dryRun = runClean(fixture.repoDir, [
        "--dry-run",
        "--base",
        "feat/integration",
        "feat/t1",
        "feat/t2",
      ]);
      assert.equal(dryRun.status, 0, dryRun.stderr);
      assert.match(dryRun.stdout, /Would delete branch feat\/t1 \(-D\)/);
      assert.match(dryRun.stdout, /Would delete branch feat\/t2 \(-D\)/);

      const live = runClean(fixture.repoDir, [
        "--base",
        "feat/integration",
        "feat/t1",
        "feat/t2",
      ]);
      assert.equal(live.status, 0, live.stderr);
      assert.equal(await pathExists(t1Dir), false);
      assert.equal(await pathExists(t2Dir), false);
      assert.equal(branchExists(fixture.repoDir, "feat/t1"), false);
      assert.equal(branchExists(fixture.repoDir, "feat/t2"), false);
      assert.equal(await pathExists(intDir), true);
    } finally {
      await fixture.cleanup();
    }
  });

  it("deletes a merged-into---base branch with --force via -D", async () => {
    const fixture = await createTempRepo();
    try {
      const intDir = addWorktree(fixture.repoDir, "feat/int-force");
      const tDir = path.join(fixture.repoDir, ".worktrees", "feat-t-force");
      runGit(fixture.repoDir, [
        "worktree",
        "add",
        "-b",
        "feat/t-force",
        tDir,
        "feat/int-force",
      ]);
      await fs.writeFile(path.join(tDir, "tf.txt"), "tf\n");
      runGit(tDir, ["add", "tf.txt"]);
      runGit(tDir, ["commit", "-m", "tf"]);
      runGit(intDir, ["merge", "--no-ff", "-m", "merge tf", "feat/t-force"]);

      const result = runClean(fixture.repoDir, [
        "--base",
        "feat/int-force",
        "--force",
        "feat/t-force",
      ]);
      assert.equal(result.status, 0, result.stderr);
      assert.equal(await pathExists(tDir), false);
      assert.equal(branchExists(fixture.repoDir, "feat/t-force"), false);
    } finally {
      await fixture.cleanup();
    }
  });

  it("prunes a targeted prunable worktree and deletes its branch when merged into --base", async () => {
    const fixture = await createTempRepo();
    try {
      const intDir = addWorktree(fixture.repoDir, "feat/int-prunable");
      const mergedDir = path.join(
        fixture.repoDir,
        ".worktrees",
        "feat-prunable-merged"
      );
      const unmergedDir = path.join(
        fixture.repoDir,
        ".worktrees",
        "feat-prunable-unmerged"
      );

      runGit(fixture.repoDir, [
        "worktree",
        "add",
        "-b",
        "feat/prunable-merged",
        mergedDir,
        "feat/int-prunable",
      ]);
      await fs.writeFile(path.join(mergedDir, "m.txt"), "m\n");
      runGit(mergedDir, ["add", "m.txt"]);
      runGit(mergedDir, ["commit", "-m", "merged work"]);
      runGit(intDir, [
        "merge",
        "--no-ff",
        "-m",
        "merge prunable",
        "feat/prunable-merged",
      ]);

      runGit(fixture.repoDir, [
        "worktree",
        "add",
        "-b",
        "feat/prunable-unmerged",
        unmergedDir,
        "feat/int-prunable",
      ]);
      await fs.writeFile(path.join(unmergedDir, "u.txt"), "u\n");
      runGit(unmergedDir, ["add", "u.txt"]);
      runGit(unmergedDir, ["commit", "-m", "unmerged work"]);

      await fs.rm(mergedDir, { recursive: true, force: true });
      await fs.rm(unmergedDir, { recursive: true, force: true });

      const dryRun = runClean(fixture.repoDir, [
        "--dry-run",
        "--base",
        "feat/int-prunable",
        "feat/prunable-merged",
        "feat/prunable-unmerged",
      ]);
      assert.equal(dryRun.status, 0, dryRun.stderr);
      assert.match(
        dryRun.stdout,
        /Would prune stale worktree.*prunable-merged/
      );
      assert.match(dryRun.stdout, /Would delete branch feat\/prunable-merged/);
      assert.match(
        dryRun.stdout,
        /Would keep unmerged branch feat\/prunable-unmerged/
      );

      const live = runClean(fixture.repoDir, [
        "--base",
        "feat/int-prunable",
        "feat/prunable-merged",
        "feat/prunable-unmerged",
      ]);
      assert.equal(live.status, 0, live.stderr);
      assert.match(live.stdout, /Pruned stale worktree.*prunable-merged/);
      assert.doesNotMatch(
        runGit(fixture.repoDir, ["worktree", "list", "--porcelain"]),
        /feat-prunable-/
      );
      assert.equal(
        branchExists(fixture.repoDir, "feat/prunable-merged"),
        false
      );
      assert.equal(
        branchExists(fixture.repoDir, "feat/prunable-unmerged"),
        true
      );
    } finally {
      await fixture.cleanup();
    }
  });

  it("refuses to partially delete a worktree when .git/worktrees metadata is read-only", async () => {
    const fixture = await createTempRepo();
    const wtMetaDir = path.join(fixture.repoDir, ".git", "worktrees");
    try {
      const wtDir = addWorktree(fixture.repoDir, "feat/ro-meta");
      await fs.writeFile(path.join(wtDir, "ro.txt"), "ro\n");
      runGit(wtDir, ["add", "ro.txt"]);
      runGit(wtDir, ["commit", "-m", "feat: ro-meta"]);
      runGit(fixture.repoDir, [
        "merge",
        "--no-ff",
        "-m",
        "merge ro",
        "feat/ro-meta",
      ]);

      await fs.chmod(wtMetaDir, 0o555);

      const result = runClean(fixture.repoDir, ["feat/ro-meta"]);
      assert.notEqual(result.status, 0);
      assert.match(result.stderr, /cannot write git worktree metadata/i);
      assert.equal(
        await pathExists(wtDir),
        true,
        "Worktree directory must remain intact when metadata is not writable"
      );
      assert.equal(branchExists(fixture.repoDir, "feat/ro-meta"), true);
    } finally {
      await fs.chmod(wtMetaDir, 0o755).catch(() => {});
      await fixture.cleanup();
    }
  });
});
