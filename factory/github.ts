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

export interface GitHubTokenKeychainConfig {
  service: string;
  account: string;
}

export type KeychainLookupResult =
  | { status: "found"; password: string }
  | { status: "not_found" }
  | { status: "error"; reason: string };

export type ExecSecurityFile = (
  file: string,
  args: readonly string[],
  options: { timeout: number; maxBuffer: number }
) => Promise<{ stdout: string; stderr: string }>;

export interface ReadMacOsKeychainPasswordOptions {
  timeoutMs?: number;
  execFile?: ExecSecurityFile;
}

export type MacOsKeychainReader = (
  config: GitHubTokenKeychainConfig
) => Promise<KeychainLookupResult>;

export interface ResolveFactoryGitHubTokenOptions {
  env?: NodeJS.ProcessEnv;
  keychain?: GitHubTokenKeychainConfig;
  platform?: NodeJS.Platform;
  readKeychain?: MacOsKeychainReader;
}

export interface ResolveOptionalFactoryGitHubTokenOptions extends ResolveFactoryGitHubTokenOptions {
  warn?: (message: string) => void;
}

const MAX_BUFFER_BYTES = 10 * 1024 * 1024;
const DEFAULT_PR_LIST_LIMIT = "100";
const MACOS_SECURITY_BINARY = "/usr/bin/security";
const KEYCHAIN_LOOKUP_TIMEOUT_MS = 5_000;
const KEYCHAIN_ITEM_NOT_FOUND_EXIT_CODE = 44;
const KEYCHAIN_ITEM_NOT_FOUND_PATTERN = /could not be found/i;
const MISSING_GITHUB_TOKEN_MESSAGE =
  "Missing GitHub token. Set FACTORY_GITHUB_TOKEN (or GITHUB_TOKEN) for the factory orchestrator.";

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

async function defaultExecSecurityFile(
  file: string,
  args: readonly string[],
  options: { timeout: number; maxBuffer: number }
): Promise<{ stdout: string; stderr: string }> {
  const { stdout, stderr } = await execFileAsync(file, [...args], {
    timeout: options.timeout,
    maxBuffer: options.maxBuffer,
  });
  return {
    stdout: typeof stdout === "string" ? stdout : String(stdout),
    stderr: typeof stderr === "string" ? stderr : String(stderr),
  };
}

function toSingleLine(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

export async function readMacOsKeychainPassword(
  config: GitHubTokenKeychainConfig,
  options: ReadMacOsKeychainPasswordOptions = {}
): Promise<KeychainLookupResult> {
  const timeoutMs = options.timeoutMs ?? KEYCHAIN_LOOKUP_TIMEOUT_MS;
  const execFileFn = options.execFile ?? defaultExecSecurityFile;

  try {
    const { stdout } = await execFileFn(
      MACOS_SECURITY_BINARY,
      [
        "find-generic-password",
        "-a",
        config.account,
        "-s",
        config.service,
        "-w",
      ],
      {
        timeout: timeoutMs,
        maxBuffer: MAX_BUFFER_BYTES,
      }
    );
    const password = stdout.trim();
    return password.length > 0
      ? { status: "found", password }
      : { status: "not_found" };
  } catch (error) {
    const err = error as {
      code?: unknown;
      killed?: unknown;
      stderr?: unknown;
      message?: unknown;
    };

    if (err.killed === true || err.code === "ETIMEDOUT") {
      return {
        status: "error",
        reason: `macOS Keychain lookup timed out after ${timeoutMs}ms (Keychain may be locked or waiting for authorization)`,
      };
    }

    const stderrText =
      typeof err.stderr === "string"
        ? err.stderr
        : Buffer.isBuffer(err.stderr)
          ? err.stderr.toString("utf8")
          : "";
    const messageText = typeof err.message === "string" ? err.message : "";

    if (
      err.code === KEYCHAIN_ITEM_NOT_FOUND_EXIT_CODE ||
      KEYCHAIN_ITEM_NOT_FOUND_PATTERN.test(stderrText) ||
      KEYCHAIN_ITEM_NOT_FOUND_PATTERN.test(messageText)
    ) {
      return { status: "not_found" };
    }

    const detail =
      toSingleLine(stderrText) || toSingleLine(messageText) || "Unknown error";
    return { status: "error", reason: detail };
  }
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
    throw new Error(MISSING_GITHUB_TOKEN_MESSAGE);
  }
  return token;
}

function formatKeychainSetupCommand(
  keychain: GitHubTokenKeychainConfig
): string {
  return `security add-generic-password -U -a ${keychain.account} -s ${keychain.service} -w`;
}

type TokenLookupOutcome =
  | { kind: "token"; token: string }
  | { kind: "missing" }
  | { kind: "keychain_not_found"; keychain: GitHubTokenKeychainConfig }
  | {
      kind: "keychain_error";
      keychain: GitHubTokenKeychainConfig;
      reason: string;
    };

async function lookupTokenFromEnvOrKeychain(
  options: ResolveFactoryGitHubTokenOptions
): Promise<TokenLookupOutcome> {
  const envToken = resolveOptionalFactoryGitHubToken(
    options.env ?? process.env
  );
  if (envToken) {
    return { kind: "token", token: envToken };
  }

  const platform = options.platform ?? process.platform;
  if (platform !== "darwin" || !options.keychain) {
    return { kind: "missing" };
  }

  const readKeychain = options.readKeychain ?? readMacOsKeychainPassword;
  const result = await readKeychain(options.keychain);
  if (result.status === "found") {
    const trimmed = result.password.trim();
    if (trimmed.length > 0) {
      return { kind: "token", token: trimmed };
    }
    return { kind: "keychain_not_found", keychain: options.keychain };
  }
  if (result.status === "error") {
    return {
      kind: "keychain_error",
      keychain: options.keychain,
      reason: result.reason,
    };
  }
  return { kind: "keychain_not_found", keychain: options.keychain };
}

export async function resolveFactoryGitHubTokenWithKeychain(
  options: ResolveFactoryGitHubTokenOptions = {}
): Promise<string> {
  const outcome = await lookupTokenFromEnvOrKeychain(options);
  if (outcome.kind === "token") {
    return outcome.token;
  }
  if (outcome.kind === "keychain_error") {
    const setupCommand = formatKeychainSetupCommand(outcome.keychain);
    throw new Error(
      `Failed to read GitHub token from macOS Keychain (${toSingleLine(outcome.reason)}). Set FACTORY_GITHUB_TOKEN or store a token with: ${setupCommand}`
    );
  }
  if (outcome.kind === "keychain_not_found") {
    const setupCommand = formatKeychainSetupCommand(outcome.keychain);
    throw new Error(
      `Missing GitHub token. Set FACTORY_GITHUB_TOKEN (or GITHUB_TOKEN), or store it in macOS Keychain with: ${setupCommand}`
    );
  }
  throw new Error(MISSING_GITHUB_TOKEN_MESSAGE);
}

export async function resolveOptionalFactoryGitHubTokenWithKeychain(
  options: ResolveOptionalFactoryGitHubTokenOptions = {}
): Promise<string | undefined> {
  const outcome = await lookupTokenFromEnvOrKeychain(options);
  if (outcome.kind === "token") {
    return outcome.token;
  }
  if (outcome.kind === "keychain_error") {
    const warn = options.warn ?? ((message: string) => console.error(message));
    warn(
      `Warning: macOS Keychain lookup failed (${toSingleLine(outcome.reason)}); falling back to gh default auth.`
    );
  }
  return undefined;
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

function parsePullRequestArray(stdout: string): unknown[] {
  const parsed: unknown = JSON.parse(stdout);
  if (!Array.isArray(parsed)) {
    throw new Error("Expected gh pr list --json output to be a JSON array");
  }
  return parsed;
}

function parseBasePullRequest(
  item: unknown,
  index: number
): OpenPullRequest & { raw: Record<string, unknown> } {
  if (typeof item !== "object" || item === null) {
    throw new Error(`Invalid pull request entry at index ${index}`);
  }
  const candidate = item as Partial<OpenPullRequest> & Record<string, unknown>;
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
    raw: candidate,
  };
}

export function parseOpenPullRequestsJson(stdout: string): OpenPullRequest[] {
  return parsePullRequestArray(stdout).map((item, index) => {
    const { number, headRefName, url, title } = parseBasePullRequest(
      item,
      index
    );
    return { number, headRefName, url, title };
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
  return parsePullRequestArray(stdout).map((item, index) => {
    const base = parseBasePullRequest(item, index);
    const rawMergedAt = base.raw.mergedAt;
    if (
      rawMergedAt !== null &&
      rawMergedAt !== undefined &&
      typeof rawMergedAt !== "string"
    ) {
      throw new Error(
        `Malformed closed pull request mergedAt field at index ${index}: ${JSON.stringify(item)}`
      );
    }
    const mergedAt =
      typeof rawMergedAt === "string" && rawMergedAt.length > 0
        ? rawMergedAt
        : null;
    return {
      number: base.number,
      headRefName: base.headRefName,
      url: base.url,
      title: base.title,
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
    "--search",
    "is:unmerged",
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
