import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import type { Ticket } from "./tickets.ts";

const execFileAsync = promisify(execFile);

export const PR_BODY_RELATIVE_PATH = path.join(
  "factory",
  ".logs",
  "pr-body.md"
);

export interface GitHubRepoSlug {
  owner: string;
  repo: string;
}

export interface CreatePullRequestOptions {
  cwd: string;
  head: string;
  base: string;
  title: string;
  bodyFilePath: string;
  token: string;
}

export interface PullRequestResult {
  number: number;
  url: string;
}

export interface OpenPullRequest {
  number: number;
  headRefName: string;
  url: string;
  title: string;
}

export interface ClosedPullRequest {
  number: number;
  headRefName: string;
  url: string;
  title: string;
  mergedAt: string | null;
}

export interface ListOpenPullRequestsOptions {
  cwd: string;
  token?: string;
}

export interface ListClosedPullRequestsOptions {
  cwd: string;
  token?: string;
  head?: string;
}

const MAX_BUFFER_BYTES = 10 * 1024 * 1024;
const DEFAULT_PR_LIST_LIMIT = "100";

const HTTPS_REMOTE_PATTERN =
  /^https:\/\/(?:[^@]+@)?github\.com\/([^/]+)\/([^/]+?)(?:\.git)?$/i;
const SSH_REMOTE_PATTERN =
  /^(?:ssh:\/\/)?git@github\.com[:/]([^/]+)\/([^/]+?)(?:\.git)?$/i;
const PR_URL_PATTERN = /https:\/\/github\.com\/[^/\s]+\/[^/\s]+\/pull\/(\d+)/;

export function parseGitHubRepoSlug(remoteUrl: string): GitHubRepoSlug {
  const trimmed = remoteUrl.trim();
  const match =
    trimmed.match(HTTPS_REMOTE_PATTERN) ?? trimmed.match(SSH_REMOTE_PATTERN);
  if (!match) {
    throw new Error(`Unsupported GitHub remote URL: ${remoteUrl}`);
  }
  return { owner: match[1], repo: match[2] };
}

export function buildHttpsGitHubUrl(remoteUrl: string): string {
  const { owner, repo } = parseGitHubRepoSlug(remoteUrl);
  return `https://github.com/${owner}/${repo}.git`;
}

export function resolveOptionalFactoryGitHubToken(
  env: NodeJS.ProcessEnv = process.env
): string | undefined {
  const token =
    env.FACTORY_GITHUB_TOKEN?.trim() ||
    env.GITHUB_TOKEN?.trim() ||
    env.GH_TOKEN?.trim();
  return token || undefined;
}

export function resolveFactoryGitHubToken(
  env: NodeJS.ProcessEnv = process.env
): string {
  const token = resolveOptionalFactoryGitHubToken(env);
  if (!token) {
    throw new Error(
      "Missing GitHub token. Set FACTORY_GITHUB_TOKEN (or GITHUB_TOKEN) for the factory orchestrator."
    );
  }
  return token;
}

function buildGhEnv(token?: string): NodeJS.ProcessEnv {
  if (!token) {
    return { ...process.env };
  }
  return {
    ...process.env,
    GH_TOKEN: token,
    GITHUB_TOKEN: token,
  };
}

function scrubToken(message: string, token?: string): string {
  return token ? message.replaceAll(token, "***") : message;
}

async function runGh(
  args: readonly string[],
  options: { cwd: string; token?: string; errorPrefix: string }
): Promise<string> {
  try {
    const { stdout } = await execFileAsync("gh", [...args], {
      cwd: options.cwd,
      maxBuffer: MAX_BUFFER_BYTES,
      env: buildGhEnv(options.token),
    });
    return stdout;
  } catch (error) {
    const rawMessage = error instanceof Error ? error.message : String(error);
    throw new Error(
      `${options.errorPrefix}: ${scrubToken(rawMessage, options.token)}`
    );
  }
}

export function buildPullRequestBody(ticket: Ticket): string {
  const lines = [
    `Implements ticket \`${ticket.id}\` (\`${ticket.path}\`).`,
    "",
    `- **Ticket:** \`${ticket.path}\``,
  ];
  if (ticket.specPath) {
    lines.push(`- **Spec:** \`${ticket.specPath}\``);
  }
  lines.push(
    `- **Branch:** \`${ticket.branch}\``,
    "",
    "Opened automatically by `factory start` after `check` passed."
  );
  return lines.join("\n");
}

export async function resolvePullRequestBody(
  worktreePath: string,
  ticket: Ticket
): Promise<string> {
  const draftedPath = path.join(worktreePath, PR_BODY_RELATIVE_PATH);
  try {
    const drafted = (await fs.readFile(draftedPath, "utf8")).trim();
    if (drafted.length > 0) {
      return drafted;
    }
  } catch {
    // Fall back to default template when model did not draft a PR body.
  }
  return buildPullRequestBody(ticket);
}

export async function createPullRequest(
  options: CreatePullRequestOptions
): Promise<PullRequestResult> {
  const stdout = await runGh(
    [
      "pr",
      "create",
      "--base",
      options.base,
      "--head",
      options.head,
      "--title",
      options.title,
      "--body-file",
      options.bodyFilePath,
    ],
    {
      cwd: options.cwd,
      token: options.token,
      errorPrefix: "Failed to create GitHub pull request",
    }
  );

  const match = stdout.match(PR_URL_PATTERN);
  if (!match) {
    throw new Error(
      `Unexpected gh pr create output (no PR URL found): ${stdout.trim()}`
    );
  }

  return {
    number: Number.parseInt(match[1], 10),
    url: match[0],
  };
}

export function parseOpenPullRequestsJson(stdout: string): OpenPullRequest[] {
  const parsed: unknown = JSON.parse(stdout);
  if (!Array.isArray(parsed)) {
    throw new Error("Expected gh pr list --json output to be a JSON array");
  }

  return parsed.map((item: unknown, index: number) => {
    if (typeof item !== "object" || item === null) {
      throw new Error(`Invalid pull request entry at index ${index}`);
    }
    const candidate = item as Partial<OpenPullRequest>;
    if (
      typeof candidate.number !== "number" ||
      typeof candidate.headRefName !== "string" ||
      typeof candidate.url !== "string" ||
      typeof candidate.title !== "string"
    ) {
      throw new Error(
        `Malformed pull request fields at index ${index}: ${JSON.stringify(item)}`
      );
    }
    return {
      number: candidate.number,
      headRefName: candidate.headRefName,
      url: candidate.url,
      title: candidate.title,
    };
  });
}

export async function listOpenPullRequests(
  options: ListOpenPullRequestsOptions
): Promise<OpenPullRequest[]> {
  const stdout = await runGh(
    [
      "pr",
      "list",
      "--state",
      "open",
      "--limit",
      DEFAULT_PR_LIST_LIMIT,
      "--json",
      "number,headRefName,url,title",
    ],
    {
      cwd: options.cwd,
      token: options.token,
      errorPrefix: "Failed to list open GitHub pull requests",
    }
  );
  return parseOpenPullRequestsJson(stdout);
}

export function parseClosedPullRequestsJson(
  stdout: string
): ClosedPullRequest[] {
  const parsed: unknown = JSON.parse(stdout);
  if (!Array.isArray(parsed)) {
    throw new Error("Expected gh pr list --json output to be a JSON array");
  }

  return parsed.map((item: unknown, index: number) => {
    if (typeof item !== "object" || item === null) {
      throw new Error(`Invalid pull request entry at index ${index}`);
    }
    const candidate = item as Partial<ClosedPullRequest>;
    if (
      typeof candidate.number !== "number" ||
      typeof candidate.headRefName !== "string" ||
      typeof candidate.url !== "string" ||
      typeof candidate.title !== "string" ||
      (candidate.mergedAt !== null &&
        candidate.mergedAt !== undefined &&
        typeof candidate.mergedAt !== "string")
    ) {
      throw new Error(
        `Malformed closed pull request fields at index ${index}: ${JSON.stringify(item)}`
      );
    }
    const mergedAt =
      typeof candidate.mergedAt === "string" && candidate.mergedAt.length > 0
        ? candidate.mergedAt
        : null;
    return {
      number: candidate.number,
      headRefName: candidate.headRefName,
      url: candidate.url,
      title: candidate.title,
      mergedAt,
    };
  });
}

export async function listClosedUnmergedPullRequests(
  options: ListClosedPullRequestsOptions
): Promise<ClosedPullRequest[]> {
  const args = [
    "pr",
    "list",
    "--state",
    "closed",
    "--limit",
    DEFAULT_PR_LIST_LIMIT,
    "--json",
    "number,headRefName,url,title,mergedAt",
  ];
  if (options.head) {
    args.push("--head", options.head);
  }
  const stdout = await runGh(args, {
    cwd: options.cwd,
    token: options.token,
    errorPrefix: "Failed to list closed GitHub pull requests",
  });
  return parseClosedPullRequestsJson(stdout).filter(
    (pr) => pr.mergedAt === null
  );
}
