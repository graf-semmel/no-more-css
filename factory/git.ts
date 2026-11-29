import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { isTicketFilePath } from "./tickets.ts";

const execFileAsync = promisify(execFile);
const MAX_BUFFER_BYTES = 10 * 1024 * 1024;

interface GitCommandOptions {
  cwd: string;
  githubToken?: string;
}

async function runGit(
  args: readonly string[],
  options: GitCommandOptions
): Promise<string> {
  const fullArgs: string[] = [];
  let basicAuth: string | undefined;
  if (options.githubToken) {
    basicAuth = Buffer.from(
      `x-access-token:${options.githubToken}`,
      "utf8"
    ).toString("base64");
    fullArgs.push(
      "-c",
      `http.https://github.com/.extraheader=AUTHORIZATION: basic ${basicAuth}`
    );
  }
  fullArgs.push(...args);

  try {
    const { stdout } = await execFileAsync("git", fullArgs, {
      cwd: options.cwd,
      maxBuffer: MAX_BUFFER_BYTES,
      env: {
        ...process.env,
        GIT_TERMINAL_PROMPT: "0",
      },
    });
    return stdout;
  } catch (error) {
    let message = error instanceof Error ? error.message : String(error);
    if (options.githubToken) {
      message = message.replaceAll(options.githubToken, "***");
    }
    if (basicAuth) {
      message = message.replaceAll(basicAuth, "***");
    }
    throw new Error(`git ${args.join(" ")} failed: ${message}`);
  }
}

export async function fetchOriginMain(
  repoRoot: string,
  githubToken?: string
): Promise<void> {
  await runGit(["fetch", "origin", "main"], { cwd: repoRoot, githubToken });
}

export async function listOriginMainTicketPaths(
  repoRoot: string
): Promise<string[]> {
  const stdout = await runGit(
    ["ls-tree", "-r", "--name-only", "origin/main", "--", ".scratch"],
    { cwd: repoRoot }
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
  return runGit(["show", `origin/main:${repoRelativePath}`], {
    cwd: repoRoot,
  });
}

async function linkWorktreeDependencies(
  repoRoot: string,
  worktreePath: string
): Promise<void> {
  const dependencyPaths = ["node_modules", path.join("docs", "node_modules")];
  for (const relativeDepPath of dependencyPaths) {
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
      // Target does not exist yet; create symlink.
    }
    await fs.mkdir(path.dirname(targetPath), { recursive: true });
    await fs.symlink(sourcePath, targetPath, "dir");
  }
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
    { cwd: repoRoot }
  );

  await linkWorktreeDependencies(repoRoot, worktreePath);

  return fs.realpath(worktreePath);
}

export async function removeWorktreeIfPresent(
  repoRoot: string,
  worktreePath: string
): Promise<void> {
  try {
    await runGit(["worktree", "remove", "--force", worktreePath], {
      cwd: repoRoot,
    });
  } catch {
    // Ignore if not registered as a git worktree.
  }

  await fs.rm(worktreePath, { recursive: true, force: true });
}

export async function getChangedFiles(worktreePath: string): Promise<string[]> {
  const [committed, unstaged, staged, untracked] = await Promise.all([
    runGit(["diff", "--name-only", "origin/main...HEAD"], {
      cwd: worktreePath,
    }),
    runGit(["diff", "--name-only"], { cwd: worktreePath }),
    runGit(["diff", "--cached", "--name-only"], { cwd: worktreePath }),
    runGit(["ls-files", "--others", "--exclude-standard"], {
      cwd: worktreePath,
    }),
  ]);

  const files = new Set<string>();
  for (const output of [committed, unstaged, staged, untracked]) {
    for (const line of output.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (trimmed.length > 0) {
        files.add(trimmed);
      }
    }
  }

  return [...files].sort();
}

export async function commitAllIfNeeded(
  worktreePath: string,
  message: string
): Promise<boolean> {
  await runGit(["add", "-A"], { cwd: worktreePath });
  const staged = await runGit(["diff", "--cached", "--name-only"], {
    cwd: worktreePath,
  });
  if (staged.trim().length === 0) {
    return false;
  }
  await runGit(["commit", "-m", message], { cwd: worktreePath });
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
    {
      cwd: worktreePath,
      githubToken,
    }
  );
}

export async function getOriginRemoteUrl(repoRoot: string): Promise<string> {
  const stdout = await runGit(["remote", "get-url", "origin"], {
    cwd: repoRoot,
  });
  return stdout.trim();
}
