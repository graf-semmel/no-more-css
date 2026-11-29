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

export function resolveFactoryGitHubToken(
  env: NodeJS.ProcessEnv = process.env
): string {
  const token = env.FACTORY_GITHUB_TOKEN?.trim() || env.GITHUB_TOKEN?.trim();
  if (!token) {
    throw new Error(
      "Missing GitHub token. Set FACTORY_GITHUB_TOKEN (or GITHUB_TOKEN) for the factory orchestrator."
    );
  }
  return token;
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
  try {
    const { stdout } = await execFileAsync(
      "gh",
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
        env: {
          ...process.env,
          GH_TOKEN: options.token,
          GITHUB_TOKEN: options.token,
        },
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
  } catch (error) {
    const rawMessage = error instanceof Error ? error.message : String(error);
    const scrubbed = rawMessage.replaceAll(options.token, "***");
    throw new Error(`Failed to create GitHub pull request: ${scrubbed}`);
  }
}
