import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const ALLOWED_BRANCH_CHARS = /^[A-Za-z0-9._/-]+$/;
const RESERVED_BRANCHES = new Set(["main", "master"]);
const WORKTREE_ROOT_DIR = ".worktrees";

export interface LockfilePackageEntry {
  version?: string;
  integrity?: string;
  optional?: boolean;
  devOptional?: boolean;
}

export interface LockfileJson {
  packages?: Record<string, LockfilePackageEntry>;
}

export interface DependencySyncResult {
  ok: boolean;
  reason?: string;
}

export function deriveWorktreeSlug(branchName: string): string {
  const trimmed = branchName.trim();
  if (trimmed.length === 0) {
    throw new Error("Branch name must not be empty.");
  }
  if (RESERVED_BRANCHES.has(trimmed)) {
    throw new Error(
      `Refusing to create a worktree for reserved branch "${trimmed}".`
    );
  }
  if (
    trimmed.startsWith("/") ||
    trimmed.endsWith("/") ||
    trimmed.includes("..") ||
    !ALLOWED_BRANCH_CHARS.test(trimmed)
  ) {
    throw new Error(`Invalid branch name "${branchName}".`);
  }
  return trimmed.replaceAll("/", "-");
}

export function checkInstalledSync(
  lockfile: LockfileJson,
  hiddenLockfile: LockfileJson
): DependencySyncResult {
  const expectedPackages = lockfile.packages ?? {};
  const installedPackages = hiddenLockfile.packages ?? {};

  for (const [pkgPath, meta] of Object.entries(expectedPackages)) {
    if (pkgPath === "" || meta.optional || meta.devOptional) {
      continue;
    }

    const installed = installedPackages[pkgPath];
    if (!installed) {
      return {
        ok: false,
        reason: `missing installed package "${pkgPath}"`,
      };
    }

    if (installed.version !== meta.version) {
      return {
        ok: false,
        reason: `version mismatch for "${pkgPath}" (installed ${installed.version ?? "unknown"}, lockfile ${meta.version ?? "unknown"})`,
      };
    }

    if (meta.integrity && installed.integrity !== meta.integrity) {
      return {
        ok: false,
        reason: `integrity mismatch for "${pkgPath}"`,
      };
    }
  }

  return { ok: true };
}

export function verifyDirectoryDeps(dir: string): DependencySyncResult {
  const lockfilePath = path.join(dir, "package-lock.json");
  const nodeModulesPath = path.join(dir, "node_modules");
  const hiddenLockfilePath = path.join(nodeModulesPath, ".package-lock.json");

  if (!fs.existsSync(lockfilePath)) {
    return {
      ok: false,
      reason: `missing ${lockfilePath}`,
    };
  }
  if (!fs.existsSync(nodeModulesPath)) {
    return {
      ok: false,
      reason: `missing ${nodeModulesPath}`,
    };
  }
  if (!fs.existsSync(hiddenLockfilePath)) {
    return {
      ok: false,
      reason: `missing ${hiddenLockfilePath}`,
    };
  }

  try {
    const lockfile = JSON.parse(
      fs.readFileSync(lockfilePath, "utf8")
    ) as LockfileJson;
    const hiddenLockfile = JSON.parse(
      fs.readFileSync(hiddenLockfilePath, "utf8")
    ) as LockfileJson;
    return checkInstalledSync(lockfile, hiddenLockfile);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      ok: false,
      reason: `failed to read lockfiles: ${message}`,
    };
  }
}

function runGit(
  args: readonly string[],
  options?: { allowFailure?: boolean }
): string {
  const result = spawnSync("git", args, {
    encoding: "utf8",
  });
  if (result.status !== 0) {
    if (options?.allowFailure) {
      return "";
    }
    const detail = (result.stderr || result.stdout || "").trim();
    throw new Error(
      `git ${args.join(" ")} failed${detail ? `: ${detail}` : ""}`
    );
  }
  return result.stdout.trim();
}

function cloneNodeModules(src: string, dst: string): void {
  if (process.platform === "darwin") {
    const cow = spawnSync("cp", ["-c", "-R", src, dst], { stdio: "inherit" });
    if (cow.status === 0) {
      return;
    }
  }

  const fallback = spawnSync("cp", ["-R", src, dst], { stdio: "inherit" });
  if (fallback.status !== 0) {
    throw new Error(`Failed to copy ${src} to ${dst}.`);
  }
}

function printUsage(): void {
  console.error("Usage: npm run worktree -- <branch-name> [base-ref]");
}

function main(argv: readonly string[]): void {
  if (argv.length === 0 || argv.includes("--help") || argv.includes("-h")) {
    printUsage();
    process.exitCode = 1;
    return;
  }

  const branchName = argv[0];
  const baseRef = argv[1] ?? "main";

  const commonDir = runGit(["rev-parse", "--git-common-dir"]);
  const primaryRoot = path.dirname(path.resolve(process.cwd(), commonDir));
  const slug = deriveWorktreeSlug(branchName);

  runGit(["check-ref-format", "--branch", branchName]);

  const worktreeDir = path.join(primaryRoot, WORKTREE_ROOT_DIR, slug);
  if (fs.existsSync(worktreeDir)) {
    throw new Error(`Worktree path already exists: ${worktreeDir}`);
  }

  const depTargets = [
    { label: "root", rel: "." },
    { label: "docs", rel: "docs" },
  ] as const;

  for (const target of depTargets) {
    const dir = path.join(primaryRoot, target.rel);
    const status = verifyDirectoryDeps(dir);
    if (!status.ok) {
      throw new Error(
        `Primary ${target.label} dependencies are missing or stale (${status.reason}). Run "npm run setup" in ${primaryRoot} first.`
      );
    }
  }

  const branchCheck = spawnSync(
    "git",
    ["show-ref", "--verify", "--quiet", `refs/heads/${branchName}`],
    { stdio: "ignore" }
  );

  if (branchCheck.status === 0) {
    runGit(["worktree", "add", worktreeDir, branchName]);
  } else {
    runGit(["worktree", "add", "-b", branchName, worktreeDir, baseRef]);
  }

  for (const target of depTargets) {
    const rootLockPath = path.join(
      primaryRoot,
      target.rel,
      "package-lock.json"
    );
    const worktreeLockPath = path.join(
      worktreeDir,
      target.rel,
      "package-lock.json"
    );
    const rootLock = fs.readFileSync(rootLockPath);
    const worktreeLock = fs.readFileSync(worktreeLockPath);

    if (!rootLock.equals(worktreeLock)) {
      throw new Error(
        `Worktree ${target.label} package-lock.json differs from primary root. Run "npm run setup" inside ${worktreeDir}.`
      );
    }

    cloneNodeModules(
      path.join(primaryRoot, target.rel, "node_modules"),
      path.join(worktreeDir, target.rel, "node_modules")
    );
  }

  console.log(`Created worktree ${worktreeDir} on branch ${branchName}.`);
}

const isMainModule =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (isMainModule) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`Error: ${message}`);
    process.exitCode = 1;
  }
}
