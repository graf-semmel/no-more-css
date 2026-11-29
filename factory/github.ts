import type { Ticket } from "./tickets.ts";

export interface GitHubRepoSlug {
  owner: string;
  repo: string;
}

export interface CreatePullRequestOptions {
  owner: string;
  repo: string;
  head: string;
  base: string;
  title: string;
  body: string;
  token: string;
}

export interface PullRequestResult {
  number: number;
  url: string;
}

const GITHUB_API_BASE = "https://api.github.com";
const HTTPS_REMOTE_PATTERN =
  /^https:\/\/(?:[^@]+@)?github\.com\/([^/]+)\/([^/]+?)(?:\.git)?$/i;
const SSH_REMOTE_PATTERN =
  /^(?:ssh:\/\/)?git@github\.com[:/]([^/]+)\/([^/]+?)(?:\.git)?$/i;

export function parseGitHubRepoSlug(remoteUrl: string): GitHubRepoSlug {
  const trimmed = remoteUrl.trim();
  const match =
    trimmed.match(HTTPS_REMOTE_PATTERN) ?? trimmed.match(SSH_REMOTE_PATTERN);
  if (!match) {
    throw new Error(`Unsupported GitHub remote URL: ${remoteUrl}`);
  }
  return {
    owner: match[1],
    repo: match[2],
  };
}

export function resolveFactoryGitHubToken(
  env: NodeJS.ProcessEnv = process.env
): string {
  const token =
    env.FACTORY_GITHUB_TOKEN?.trim() ||
    env.GITHUB_TOKEN?.trim() ||
    env.GH_TOKEN?.trim();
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

interface GitHubPullRequestResponse {
  number?: number;
  html_url?: string;
  message?: string;
}

export async function createPullRequest(
  options: CreatePullRequestOptions
): Promise<PullRequestResult> {
  const endpoint = `${GITHUB_API_BASE}/repos/${encodeURIComponent(
    options.owner
  )}/${encodeURIComponent(options.repo)}/pulls`;

  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${options.token}`,
      Accept: "application/vnd.github+json",
      "Content-Type": "application/json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "no-more-css-factory",
    },
    body: JSON.stringify({
      title: options.title,
      body: options.body,
      head: options.head,
      base: options.base,
    }),
  });

  const payload = (await response.json()) as GitHubPullRequestResponse;
  if (!response.ok || typeof payload.number !== "number" || !payload.html_url) {
    const detail = payload.message ?? `HTTP ${response.status}`;
    throw new Error(`Failed to create GitHub pull request: ${detail}`);
  }

  return {
    number: payload.number,
    url: payload.html_url,
  };
}
