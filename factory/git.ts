import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { isTicketFilePath } from "./tickets.ts";

const execFileAsync = promisify(execFile);
const MAX_BUFFER_BYTES = 10 * 1024 * 1024;

async function runGit(
  args: readonly string[],
  cwd: string,
  githubToken?: string
): Promise<string> {
  const fullArgs: string[] = [];
  let basicAuth: string | undefined;
  if (githubToken) {
    basicAuth = Buffer.from(`x-access-token:${githubToken}`, "utf8").toString(
      "base64"
    );
    fullArgs.push(
      "-c",
      `http.https://github.com/.extraheader=AUTHORIZATION: basic ${basicAuth}`
    );
  }
  fullArgs.push(...args);

  try {
    const { stdout } = await execFileAsync("git", fullArgs, {
      cwd,
      maxBuffer: MAX_BUFFER_BYTES,
      env: {
        ...process.env,
        GIT_TERMINAL_PROMPT: "0",
        GIT_SSH_COMMAND: process.env.GIT_SSH_COMMAND ?? "ssh -o BatchMode=yes",
      },
    });
    return stdout;
  } catch (error) {
    let message = error instanceof Error ? error.message : String(error);
    if (githubToken) {
      message = message.replaceAll(githubToken, "***");
    }
    if (basicAuth) {
      message = message.replaceAll(basicAuth, "***");
    }
    throw new Error(`git ${args.join(" ")} failed: ${message}`);
  }
}

export async function fetchOriginMain(
  repoRoot: string,
  githubToken?: string,
  httpsRemoteUrl?: string
): Promise<void> {
  if (githubToken && httpsRemoteUrl) {
    await runGit(
      ["fetch", httpsRemoteUrl, "+refs/heads/main:refs/remotes/origin/main"],
      repoRoot,
      githubToken
    );
    return;
  }

  try {
    await runGit(["fetch", "origin", "main"], repoRoot, githubToken);
  } catch (originError) {
    if (!httpsRemoteUrl) {
      throw originError;
    }
    await runGit(
      ["fetch", httpsRemoteUrl, "+refs/heads/main:refs/remotes/origin/main"],
      repoRoot
    );
  }
}

export async function listOriginMainTicketPaths(
  repoRoot: string
): Promise<string[]> {
  const stdout = await runGit(
    ["ls-tree", "-r", "--name-only", "origin/main", "--", ".scratch"],
    repoRoot
  );
  return stdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && isTicketFilePath(line));
}

export async function readFileFromOriginMain(
  repoRoot: string,
  repoRelativePath: string
): Promise<string> {
  return runGit(["show", `origin/main:${repoRelativePath}`], repoRoot);
}

export interface WorktreeDependenciesOptions {
  platform?: NodeJS.Platform;
  cloneDirectory?: (sourcePath: string, targetPath: string) => Promise<void>;
}

async function defaultCloneDirectory(
  sourcePath: string,
  targetPath: string
): Promise<void> {
  // `-c` uses APFS clonefile(2) on macOS so worktrees stay inside their realpath
  // for Seatbelt sandbox checks without duplicating disk blocks; `-a` preserves
  // permissions and internal relative symlinks like node_modules/.bin/*.
  await execFileAsync("cp", ["-c", "-a", sourcePath, targetPath], {
    maxBuffer: MAX_BUFFER_BYTES,
  });
}

export async function linkWorktreeDependencies(
  repoRoot: string,
  worktreePath: string,
  options: WorktreeDependenciesOptions = {}
): Promise<void> {
  const platform = options.platform ?? process.platform;
  const cloneDirectory = options.cloneDirectory ?? defaultCloneDirectory;

  for (const relativeDepPath of [
    "node_modules",
    path.join("docs", "node_modules"),
  ]) {
    const sourcePath = path.join(repoRoot, relativeDepPath);
    const targetPath = path.join(worktreePath, relativeDepPath);
    try {
      await fs.access(sourcePath);
    } catch {
      continue;
    }
    try {
      await fs.lstat(targetPath);
      continue;
    } catch {
      await fs.mkdir(path.dirname(targetPath), { recursive: true });
      if (platform === "darwin") {
        try {
          await cloneDirectory(sourcePath, targetPath);
          continue;
        } catch {
          await fs.rm(targetPath, { recursive: true, force: true });
        }
      }
      await fs.symlink(sourcePath, targetPath, "dir");
    }
  }
}

export async function removeWorktreeIfPresent(
  repoRoot: string,
  worktreePath: string
): Promise<void> {
  try {
    await runGit(["worktree", "remove", "--force", worktreePath], repoRoot);
  } catch {
    // Ignore if not registered as a git worktree.
  }
  await fs.rm(worktreePath, { recursive: true, force: true });
}

export async function createFreshWorktree(
  repoRoot: string,
  worktreePath: string,
  branchName: string
): Promise<string> {
  await fs.mkdir(path.dirname(worktreePath), { recursive: true });
  await removeWorktreeIfPresent(repoRoot, worktreePath);
  await runGit(
    ["worktree", "add", "-B", branchName, worktreePath, "origin/main"],
    repoRoot
  );
  await linkWorktreeDependencies(repoRoot, worktreePath);
  return fs.realpath(worktreePath);
}

export async function getChangedFiles(worktreePath: string): Promise<string[]> {
  const [committed, porcelain] = await Promise.all([
    runGit(["diff", "--name-only", "origin/main...HEAD"], worktreePath),
    runGit(["status", "--porcelain", "-uall"], worktreePath),
  ]);

  const files = new Set<string>();
  for (const line of committed.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed.length > 0) {
      files.add(trimmed);
    }
  }
  for (const line of porcelain.split(/\r?\n/)) {
    if (line.length < 4) {
      continue;
    }
    const rawPath = line.slice(3).trim();
    const arrowIndex = rawPath.lastIndexOf(" -> ");
    const resolved =
      arrowIndex >= 0 ? rawPath.slice(arrowIndex + 4).trim() : rawPath;
    if (resolved.length > 0) {
      files.add(resolved);
    }
  }

  return [...files].sort();
}

export async function commitAllIfNeeded(
  worktreePath: string,
  message: string
): Promise<boolean> {
  await runGit(["add", "-A"], worktreePath);
  const staged = await runGit(
    ["diff", "--cached", "--name-only"],
    worktreePath
  );
  if (staged.trim().length === 0) {
    return false;
  }
  await runGit(["commit", "-m", message], worktreePath);
  return true;
}

export async function pushBranch(
  worktreePath: string,
  branchName: string,
  httpsRemoteUrl: string,
  githubToken: string
): Promise<void> {
  await runGit(
    ["push", "--force", httpsRemoteUrl, `HEAD:refs/heads/${branchName}`],
    worktreePath,
    githubToken
  );
}

export async function getOriginRemoteUrl(repoRoot: string): Promise<string> {
  return (await runGit(["remote", "get-url", "origin"], repoRoot)).trim();
}
