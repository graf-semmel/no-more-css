import { execFile, spawn } from "node:child_process";
import crypto from "node:crypto";
import fsSync from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import {
  commitAllIfNeeded,
  getOriginRemoteUrl,
  linkWorktreeDependencies,
  removeWorktreeIfPresent,
} from "./git.ts";
import {
  buildHttpsGitHubUrl,
  listOpenPullRequests,
  parseGitHubRepoSlug,
  resolveOptionalFactoryGitHubTokenWithKeychain,
} from "./github.ts";
import type {
  OpenPullRequest,
  ResolveOptionalFactoryGitHubTokenOptions,
} from "./github.ts";
import { acquireLock, loadConfig, releaseLock } from "./runner.ts";
import type { FactoryConfig, LockRecord } from "./runner.ts";

const execFileAsync = promisify(execFile);

const MAX_BUFFER_BYTES = 10 * 1024 * 1024;
const REPO_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  ".."
);

export const DEFAULT_BRANCH_PREFIX = "factory/";
export const FACTORY_FIX_MARKER = "<!-- factory-fix -->";
export const DEFAULT_MAX_FIX_ROUNDS = 2;
export const DEFAULT_LOCK_TTL_MS = 30 * 60 * 1000;
export const REVIEW_THREADS_LOCK_FILENAME = "review-threads.lock.json";

const REVIEW_THREAD_FIELDS = `
  id
  isResolved
  isOutdated
  path
  line
  originalLine
  comments(first: 100) {
    nodes {
      id
      body
      createdAt
      author {
        login
      }
    }
  }
`;

const REVIEW_THREADS_QUERY = `
query($owner: String!, $repo: String!, $prNumber: Int!, $cursor: String) {
  repository(owner: $owner, name: $repo) {
    pullRequest(number: $prNumber) {
      reviewThreads(first: 100, after: $cursor) {
        pageInfo {
          hasNextPage
          endCursor
        }
        nodes {
          ${REVIEW_THREAD_FIELDS}
        }
      }
    }
  }
}
`;

const SINGLE_REVIEW_THREAD_QUERY = `
query($threadId: ID!) {
  node(id: $threadId) {
    ... on PullRequestReviewThread {
      ${REVIEW_THREAD_FIELDS}
      pullRequest {
        number
        state
        headRefName
      }
    }
  }
}
`;

const ADD_REVIEW_THREAD_REPLY_MUTATION = `
mutation($threadId: ID!, $body: String!) {
  addPullRequestReviewThreadReply(
    input: { pullRequestReviewThreadId: $threadId, body: $body }
  ) {
    comment {
      id
      url
    }
  }
}
`;

export interface ReviewThreadComment {
  id: string;
  body: string;
  authorLogin: string | null;
  createdAt: string | null;
}

export interface ReviewThread {
  id: string;
  isResolved: boolean;
  isOutdated: boolean;
  path: string | null;
  line: number | null;
  comments: ReviewThreadComment[];
}

export type ReviewThreadClassification =
  "resolved" | "outdated" | "cap_reached" | "actionable";

export interface ClassifiedReviewThread {
  thread: ReviewThread;
  classification: Exclude<ReviewThreadClassification, "resolved">;
  factoryFixCount: number;
  awaitingHuman: boolean;
}

export interface GroupedReviewThreads {
  actionable: ClassifiedReviewThread[];
  outdated: ClassifiedReviewThread[];
  capReached: ClassifiedReviewThread[];
}

export interface PullRequestReviewReport extends GroupedReviewThreads {
  pullRequest: OpenPullRequest;
}

export interface ParsedReviewThreadsPage {
  threads: ReviewThread[];
  hasNextPage: boolean;
  endCursor: string | null;
}

export interface ReviewThreadsLockOptions {
  ttlMs?: number;
  now?: () => number;
}

export interface ReviewThreadPullRequestRef {
  number: number;
  state: string;
  headRefName: string;
}

export interface ValidateReplyActionOptions {
  outdated: boolean;
  pullRequest: ReviewThreadPullRequestRef;
  maxRounds?: number;
  branchPrefix?: string;
}

export interface CheckoutPullRequestResult {
  pullRequest: OpenPullRequest;
  worktreePath: string;
}

export interface ReplyResult {
  threadId: string;
  commentId: string;
  url: string | null;
  body: string;
}

interface RawGraphqlCommentNode {
  id?: unknown;
  body?: unknown;
  createdAt?: unknown;
  author?: { login?: unknown } | null;
}

interface RawGraphqlThreadNode {
  id?: unknown;
  isResolved?: unknown;
  isOutdated?: unknown;
  path?: unknown;
  line?: unknown;
  originalLine?: unknown;
  pullRequest?: {
    number?: unknown;
    state?: unknown;
    headRefName?: unknown;
  };
  comments?: { nodes?: unknown };
}

interface RawGraphqlThreadsResponse {
  data?: {
    repository?: {
      pullRequest?: {
        reviewThreads?: {
          pageInfo?: { hasNextPage?: unknown; endCursor?: unknown };
          nodes?: unknown;
        };
      };
    };
  };
}

interface RawGraphqlSingleThreadResponse {
  data?: {
    node?: unknown;
  };
}

interface RawGraphqlReplyResponse {
  data?: {
    addPullRequestReviewThreadReply?: {
      comment?: {
        id?: unknown;
        url?: unknown;
      };
    };
  };
}

export function filterFactoryPullRequests(
  pullRequests: readonly OpenPullRequest[],
  branchPrefix: string = DEFAULT_BRANCH_PREFIX
): OpenPullRequest[] {
  return pullRequests.filter((pr) => pr.headRefName.startsWith(branchPrefix));
}

export function countFactoryFixReplies(
  comments: readonly Pick<ReviewThreadComment, "body">[]
): number {
  return comments.filter((comment) => comment.body.includes(FACTORY_FIX_MARKER))
    .length;
}

function hasFactoryFixAsLatestComment(
  comments: readonly Pick<ReviewThreadComment, "body">[]
): boolean {
  const latest = comments[comments.length - 1];
  return latest ? latest.body.includes(FACTORY_FIX_MARKER) : false;
}

export function classifyReviewThread(
  thread: ReviewThread,
  maxRounds: number = DEFAULT_MAX_FIX_ROUNDS
): ReviewThreadClassification {
  if (thread.isResolved) {
    return "resolved";
  }
  if (countFactoryFixReplies(thread.comments) >= maxRounds) {
    return "cap_reached";
  }
  if (thread.isOutdated) {
    return "outdated";
  }
  return "actionable";
}

export function classifyPullRequestThreads(
  threads: readonly ReviewThread[],
  maxRounds: number = DEFAULT_MAX_FIX_ROUNDS
): GroupedReviewThreads {
  const actionable: ClassifiedReviewThread[] = [];
  const outdated: ClassifiedReviewThread[] = [];
  const capReached: ClassifiedReviewThread[] = [];

  for (const thread of threads) {
    const classification = classifyReviewThread(thread, maxRounds);
    if (classification === "resolved") {
      continue;
    }
    const entry: ClassifiedReviewThread = {
      thread,
      classification,
      factoryFixCount: countFactoryFixReplies(thread.comments),
      awaitingHuman: hasFactoryFixAsLatestComment(thread.comments),
    };
    if (classification === "actionable") {
      actionable.push(entry);
    } else if (classification === "outdated") {
      outdated.push(entry);
    } else {
      capReached.push(entry);
    }
  }

  return { actionable, outdated, capReached };
}

export function formatFactoryReplyBody(message: string): string {
  const trimmed = message.trim();
  if (trimmed.length === 0) {
    throw new Error("Reply body cannot be empty.");
  }
  if (trimmed.includes(FACTORY_FIX_MARKER)) {
    return trimmed;
  }
  return `${trimmed}\n\n${FACTORY_FIX_MARKER}`;
}

export function formatOutdatedThreadReply(): string {
  return formatFactoryReplyBody(
    "This review thread is outdated because the referenced code has changed. Skipping automatic code edits; please review and resolve or open a new comment on the current diff."
  );
}

export function validateReplyAction(
  thread: ReviewThread,
  options: ValidateReplyActionOptions
): void {
  const branchPrefix = options.branchPrefix ?? DEFAULT_BRANCH_PREFIX;
  if (options.pullRequest.state !== "OPEN") {
    throw new Error(
      `Refusing to reply: PR #${options.pullRequest.number} is ${options.pullRequest.state}, not OPEN.`
    );
  }
  if (!options.pullRequest.headRefName.startsWith(branchPrefix)) {
    throw new Error(
      `Refusing to reply: PR #${options.pullRequest.number} (${options.pullRequest.headRefName}) does not match factory branch prefix "${branchPrefix}".`
    );
  }

  const maxRounds = options.maxRounds ?? DEFAULT_MAX_FIX_ROUNDS;
  const classification = classifyReviewThread(thread, maxRounds);

  if (classification === "resolved") {
    throw new Error(
      `Refusing to reply: review thread ${thread.id} is already resolved.`
    );
  }
  if (classification === "cap_reached") {
    throw new Error(
      `Refusing to reply: review thread ${thread.id} has reached the ${maxRounds}-round ${FACTORY_FIX_MARKER} cap.`
    );
  }
  if (options.outdated) {
    if (classification === "actionable") {
      throw new Error(
        `Refusing to flag active review thread ${thread.id} as outdated.`
      );
    }
    if (hasFactoryFixAsLatestComment(thread.comments)) {
      throw new Error(
        `Refusing duplicate outdated reply: review thread ${thread.id} already has a ${FACTORY_FIX_MARKER} reply as its latest comment.`
      );
    }
  }
}

function parseReviewThreadNode(raw: unknown, index: number): ReviewThread {
  if (typeof raw !== "object" || raw === null) {
    throw new Error(`Malformed review thread at index ${index}`);
  }
  const node = raw as RawGraphqlThreadNode;
  if (
    typeof node.id !== "string" ||
    typeof node.isResolved !== "boolean" ||
    typeof node.isOutdated !== "boolean"
  ) {
    throw new Error(
      `Malformed review thread fields at index ${index}: ${JSON.stringify(raw)}`
    );
  }

  const rawComments = node.comments?.nodes;
  if (!Array.isArray(rawComments)) {
    throw new Error(`Missing review thread comments at index ${index}`);
  }

  const comments: ReviewThreadComment[] = rawComments.map(
    (rawComment: unknown, commentIndex: number) => {
      if (typeof rawComment !== "object" || rawComment === null) {
        throw new Error(
          `Malformed comment at thread ${node.id} index ${commentIndex}`
        );
      }
      const comment = rawComment as RawGraphqlCommentNode;
      if (typeof comment.id !== "string" || typeof comment.body !== "string") {
        throw new Error(
          `Malformed comment fields at thread ${node.id} index ${commentIndex}`
        );
      }
      return {
        id: comment.id,
        body: comment.body,
        authorLogin:
          typeof comment.author?.login === "string"
            ? comment.author.login
            : null,
        createdAt:
          typeof comment.createdAt === "string" ? comment.createdAt : null,
      };
    }
  );

  const line =
    typeof node.line === "number"
      ? node.line
      : typeof node.originalLine === "number"
        ? node.originalLine
        : null;

  return {
    id: node.id,
    isResolved: node.isResolved,
    isOutdated: node.isOutdated,
    path: typeof node.path === "string" ? node.path : null,
    line,
    comments,
  };
}

export function parseReviewThreadsGraphqlResponse(
  stdout: string
): ParsedReviewThreadsPage {
  const parsed = JSON.parse(stdout) as RawGraphqlThreadsResponse;
  const reviewThreads = parsed.data?.repository?.pullRequest?.reviewThreads;
  if (!reviewThreads || !Array.isArray(reviewThreads.nodes)) {
    throw new Error(
      "Unexpected GraphQL response: missing pullRequest.reviewThreads.nodes"
    );
  }

  const threads = reviewThreads.nodes
    .filter((node) => node !== null && node !== undefined)
    .map((node, index) => parseReviewThreadNode(node, index));

  return {
    threads,
    hasNextPage: reviewThreads.pageInfo?.hasNextPage === true,
    endCursor:
      typeof reviewThreads.pageInfo?.endCursor === "string"
        ? reviewThreads.pageInfo.endCursor
        : null,
  };
}

function formatThreadLine(
  entry: ClassifiedReviewThread,
  maxRounds: number
): string {
  const location = entry.thread.path
    ? entry.thread.line !== null
      ? `${entry.thread.path}:${entry.thread.line}`
      : entry.thread.path
    : "(file-level)";
  const statusTag = entry.awaitingHuman ? " [awaiting human]" : "";
  const firstBody = entry.thread.comments[0]?.body ?? "";
  const excerpt = firstBody.replace(/\s+/g, " ").trim().slice(0, 80);
  const suffix = excerpt.length > 0 ? ` — ${excerpt}` : "";
  return `    - ${entry.thread.id} [${location}] (rounds: ${entry.factoryFixCount}/${maxRounds})${statusTag}${suffix}`;
}

function appendClassifiedSection(
  lines: string[],
  heading: string,
  entries: readonly ClassifiedReviewThread[],
  maxRounds: number
): void {
  if (entries.length === 0) {
    return;
  }
  lines.push(`  ${heading} (${entries.length}):`);
  for (const entry of entries) {
    lines.push(formatThreadLine(entry, maxRounds));
  }
}

export function formatReviewThreadsSummary(
  reports: readonly PullRequestReviewReport[],
  maxRounds: number = DEFAULT_MAX_FIX_ROUNDS
): string {
  if (reports.length === 0) {
    return "No open factory pull requests found.";
  }

  const lines: string[] = [];
  let totalActionable = 0;
  let totalOutdated = 0;
  let totalCapReached = 0;

  for (const report of reports) {
    const { pullRequest, actionable, outdated, capReached } = report;
    totalActionable += actionable.length;
    totalOutdated += outdated.length;
    totalCapReached += capReached.length;

    lines.push(
      `PR #${pullRequest.number} (${pullRequest.headRefName}): ${pullRequest.title}`
    );
    lines.push(`  URL: ${pullRequest.url}`);

    if (
      actionable.length === 0 &&
      outdated.length === 0 &&
      capReached.length === 0
    ) {
      lines.push("  No unresolved review threads.");
      continue;
    }

    appendClassifiedSection(lines, "Actionable", actionable, maxRounds);
    appendClassifiedSection(
      lines,
      "Outdated — flag only, no code edits",
      outdated,
      maxRounds
    );
    appendClassifiedSection(
      lines,
      `Cap reached — refused, >= ${maxRounds} rounds`,
      capReached,
      maxRounds
    );
  }

  lines.push(
    `Summary: ${totalActionable} actionable, ${totalOutdated} outdated, ${totalCapReached} cap-reached across ${reports.length} factory PR(s).`
  );
  return lines.join("\n");
}

function isSessionLockFresh(
  lockPath: string,
  ttlMs: number,
  now: () => number
): boolean {
  try {
    const raw = JSON.parse(
      fsSync.readFileSync(lockPath, "utf8")
    ) as Partial<LockRecord>;
    if (typeof raw.startedAt !== "string") {
      return false;
    }
    const startedAtMs = Date.parse(raw.startedAt);
    return Number.isFinite(startedAtMs) && now() - startedAtMs < ttlMs;
  } catch {
    return false;
  }
}

export async function acquireReviewThreadsLock(
  lockPath: string,
  runId: string,
  options: ReviewThreadsLockOptions = {}
): Promise<LockRecord> {
  const ttlMs = options.ttlMs ?? DEFAULT_LOCK_TTL_MS;
  const now = options.now ?? (() => Date.now());
  return acquireLock(lockPath, runId, () =>
    isSessionLockFresh(lockPath, ttlMs, now)
  );
}

export async function releaseReviewThreadsLock(
  lockPath: string,
  runId: string
): Promise<void> {
  return releaseLock(lockPath, runId);
}

function resolveReviewLockPath(repoRoot: string): string {
  return path.join(repoRoot, "factory", ".state", REVIEW_THREADS_LOCK_FILENAME);
}

function resolveReviewWorktreePath(repoRoot: string, prNumber: number): string {
  return path.join(repoRoot, "factory", ".worktrees", `review-pr-${prNumber}`);
}

function createReviewRunId(): string {
  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  return `review-${timestamp}-${crypto.randomBytes(3).toString("hex")}`;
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

function scrubSecret(message: string, secret?: string): string {
  return secret ? message.replaceAll(secret, "***") : message;
}

async function runGhGraphql(
  query: string,
  options: {
    cwd: string;
    token?: string;
    rawFields?: Record<string, string>;
    typedFields?: Record<string, number | boolean>;
    errorPrefix: string;
  }
): Promise<string> {
  const args = ["api", "graphql", "-f", `query=${query}`];
  for (const [key, value] of Object.entries(options.rawFields ?? {})) {
    args.push("-f", `${key}=${value}`);
  }
  for (const [key, value] of Object.entries(options.typedFields ?? {})) {
    args.push("-F", `${key}=${String(value)}`);
  }

  try {
    const { stdout } = await execFileAsync("gh", args, {
      cwd: options.cwd,
      maxBuffer: MAX_BUFFER_BYTES,
      env: buildGhEnv(options.token),
    });
    return stdout;
  } catch (error) {
    const rawMessage = error instanceof Error ? error.message : String(error);
    throw new Error(
      `${options.errorPrefix}: ${scrubSecret(rawMessage, options.token)}`
    );
  }
}

async function runGit(
  args: readonly string[],
  options: { cwd: string; remoteAuth?: boolean; githubToken?: string }
): Promise<string> {
  const fullArgs: string[] = [];
  let basicAuth: string | undefined;
  if (options.remoteAuth) {
    if (options.githubToken) {
      basicAuth = Buffer.from(
        `x-access-token:${options.githubToken}`,
        "utf8"
      ).toString("base64");
      fullArgs.push(
        "-c",
        `http.https://github.com/.extraheader=AUTHORIZATION: basic ${basicAuth}`
      );
    } else {
      fullArgs.push("-c", "credential.helper=!gh auth git-credential");
    }
  }
  fullArgs.push(...args);

  try {
    const { stdout } = await execFileAsync("git", fullArgs, {
      cwd: options.cwd,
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
    message = scrubSecret(message, options.githubToken);
    message = scrubSecret(message, basicAuth);
    throw new Error(`git ${args.join(" ")} failed: ${message}`);
  }
}

async function runCheckCommand(command: string, cwd: string): Promise<number> {
  return new Promise<number>((resolve, reject) => {
    const child = spawn(command, [], {
      cwd,
      env: { ...process.env },
      shell: true,
      stdio: "inherit",
    });
    child.on("error", reject);
    child.on("close", (code) => resolve(code ?? 1));
  });
}

export async function fetchPullRequestReviewThreads(options: {
  cwd: string;
  owner: string;
  repo: string;
  prNumber: number;
  token?: string;
}): Promise<ReviewThread[]> {
  const allThreads: ReviewThread[] = [];
  let cursor: string | null = null;

  while (true) {
    const rawFields: Record<string, string> = {
      owner: options.owner,
      repo: options.repo,
    };
    if (cursor !== null) {
      rawFields.cursor = cursor;
    }

    const stdout = await runGhGraphql(REVIEW_THREADS_QUERY, {
      cwd: options.cwd,
      token: options.token,
      rawFields,
      typedFields: { prNumber: options.prNumber },
      errorPrefix: `Failed to fetch review threads for PR #${options.prNumber}`,
    });

    const page = parseReviewThreadsGraphqlResponse(stdout);
    allThreads.push(...page.threads);
    if (!page.hasNextPage || !page.endCursor) {
      break;
    }
    cursor = page.endCursor;
  }

  return allThreads;
}

async function fetchSingleReviewThread(options: {
  cwd: string;
  threadId: string;
  token?: string;
}): Promise<{
  thread: ReviewThread;
  pullRequest: ReviewThreadPullRequestRef;
}> {
  const stdout = await runGhGraphql(SINGLE_REVIEW_THREAD_QUERY, {
    cwd: options.cwd,
    token: options.token,
    rawFields: { threadId: options.threadId },
    errorPrefix: `Failed to fetch review thread ${options.threadId}`,
  });

  const parsed = JSON.parse(stdout) as RawGraphqlSingleThreadResponse;
  if (!parsed.data?.node) {
    throw new Error(`Review thread not found: ${options.threadId}`);
  }
  const thread = parseReviewThreadNode(parsed.data.node, 0);
  const rawPr = (parsed.data.node as RawGraphqlThreadNode).pullRequest;
  if (
    !rawPr ||
    typeof rawPr.number !== "number" ||
    typeof rawPr.state !== "string" ||
    typeof rawPr.headRefName !== "string"
  ) {
    throw new Error(
      `Unexpected GraphQL response: missing pullRequest metadata for thread ${options.threadId}`
    );
  }

  return {
    thread,
    pullRequest: {
      number: rawPr.number,
      state: rawPr.state,
      headRefName: rawPr.headRefName,
    },
  };
}

async function findFactoryPullRequest(
  repoRoot: string,
  prNumber: number,
  branchPrefix: string,
  token?: string
): Promise<OpenPullRequest> {
  const openPrs = await listOpenPullRequests({ cwd: repoRoot, token });
  const factoryPrs = filterFactoryPullRequests(openPrs, branchPrefix);
  const match = factoryPrs.find((pr) => pr.number === prNumber);
  if (!match) {
    throw new Error(
      `PR #${prNumber} is not an open factory PR matching prefix "${branchPrefix}".`
    );
  }
  return match;
}

export async function listFactoryReviewReports(
  repoRoot: string,
  token?: string
): Promise<PullRequestReviewReport[]> {
  const config = await loadConfig(repoRoot);
  const { owner, repo } = parseGitHubRepoSlug(
    await getOriginRemoteUrl(repoRoot)
  );
  const openPrs = await listOpenPullRequests({ cwd: repoRoot, token });
  const factoryPrs = filterFactoryPullRequests(openPrs, config.branchPrefix);

  const reports: PullRequestReviewReport[] = [];
  for (const pullRequest of factoryPrs) {
    const threads = await fetchPullRequestReviewThreads({
      cwd: repoRoot,
      owner,
      repo,
      prNumber: pullRequest.number,
      token,
    });
    reports.push({
      pullRequest,
      ...classifyPullRequestThreads(threads, DEFAULT_MAX_FIX_ROUNDS),
    });
  }

  return reports;
}

export async function checkoutFactoryPullRequest(options: {
  repoRoot: string;
  prNumber: number;
  token?: string;
}): Promise<CheckoutPullRequestResult> {
  const config = await loadConfig(options.repoRoot);
  const pullRequest = await findFactoryPullRequest(
    options.repoRoot,
    options.prNumber,
    config.branchPrefix,
    options.token
  );
  const httpsRemoteUrl = buildHttpsGitHubUrl(
    await getOriginRemoteUrl(options.repoRoot)
  );
  const remoteTrackingRef = `refs/remotes/origin/${pullRequest.headRefName}`;

  await runGit(
    [
      "fetch",
      httpsRemoteUrl,
      `+refs/heads/${pullRequest.headRefName}:${remoteTrackingRef}`,
    ],
    { cwd: options.repoRoot, remoteAuth: true, githubToken: options.token }
  );

  const worktreePath = resolveReviewWorktreePath(
    options.repoRoot,
    pullRequest.number
  );
  await fs.mkdir(path.dirname(worktreePath), { recursive: true });
  await removeWorktreeIfPresent(options.repoRoot, worktreePath);
  await runGit(
    ["worktree", "add", "--detach", worktreePath, remoteTrackingRef],
    {
      cwd: options.repoRoot,
    }
  );
  await linkWorktreeDependencies(options.repoRoot, worktreePath);

  return {
    pullRequest,
    worktreePath: await fs.realpath(worktreePath),
  };
}

export async function pushFactoryPullRequestFixes(options: {
  repoRoot: string;
  prNumber: number;
  message?: string;
  token?: string;
}): Promise<{ pullRequest: OpenPullRequest; committed: boolean }> {
  const config = await loadConfig(options.repoRoot);
  const pullRequest = await findFactoryPullRequest(
    options.repoRoot,
    options.prNumber,
    config.branchPrefix,
    options.token
  );
  const worktreePath = resolveReviewWorktreePath(
    options.repoRoot,
    pullRequest.number
  );

  try {
    await fs.access(worktreePath);
  } catch {
    throw new Error(
      `Isolated worktree for PR #${pullRequest.number} does not exist at ${worktreePath}. Run checkout first.`
    );
  }

  const checkExitCode = await runCheckCommand(
    config.checkCommand,
    worktreePath
  );
  if (checkExitCode !== 0) {
    throw new Error(
      `Check brake failed (${config.checkCommand} exited with code ${checkExitCode}). Refusing to commit or push.`
    );
  }

  const commitMessage =
    options.message?.trim() ||
    `fix: address review feedback on PR #${pullRequest.number}`;
  const committed = await commitAllIfNeeded(worktreePath, commitMessage);

  const remoteTrackingRef = `refs/remotes/origin/${pullRequest.headRefName}`;
  const aheadCountRaw = (
    await runGit(["rev-list", "--count", `${remoteTrackingRef}..HEAD`], {
      cwd: worktreePath,
    })
  ).trim();
  const aheadCount = Number.parseInt(aheadCountRaw, 10);
  if (!Number.isFinite(aheadCount) || aheadCount <= 0) {
    throw new Error(
      `No new commits to push for PR #${pullRequest.number} (${pullRequest.headRefName}).`
    );
  }

  const httpsRemoteUrl = buildHttpsGitHubUrl(
    await getOriginRemoteUrl(options.repoRoot)
  );
  await runGit(
    ["push", httpsRemoteUrl, `HEAD:refs/heads/${pullRequest.headRefName}`],
    { cwd: worktreePath, remoteAuth: true, githubToken: options.token }
  );

  return { pullRequest, committed };
}

export async function replyToReviewThread(options: {
  cwd: string;
  threadId: string;
  body?: string;
  outdated?: boolean;
  token?: string;
  maxRounds?: number;
  branchPrefix?: string;
}): Promise<ReplyResult> {
  const outdated = options.outdated === true;
  const { thread, pullRequest } = await fetchSingleReviewThread({
    cwd: options.cwd,
    threadId: options.threadId,
    token: options.token,
  });

  validateReplyAction(thread, {
    outdated,
    pullRequest,
    maxRounds: options.maxRounds ?? DEFAULT_MAX_FIX_ROUNDS,
    branchPrefix: options.branchPrefix ?? DEFAULT_BRANCH_PREFIX,
  });

  const formattedBody = outdated
    ? formatOutdatedThreadReply()
    : formatFactoryReplyBody(options.body ?? "");

  const stdout = await runGhGraphql(ADD_REVIEW_THREAD_REPLY_MUTATION, {
    cwd: options.cwd,
    token: options.token,
    rawFields: {
      threadId: options.threadId,
      body: formattedBody,
    },
    errorPrefix: `Failed to reply to review thread ${options.threadId}`,
  });

  const parsed = JSON.parse(stdout) as RawGraphqlReplyResponse;
  const comment = parsed.data?.addPullRequestReviewThreadReply?.comment;
  if (!comment || typeof comment.id !== "string") {
    throw new Error(
      `Unexpected GraphQL reply response for thread ${options.threadId}: ${stdout.trim()}`
    );
  }

  return {
    threadId: options.threadId,
    commentId: comment.id,
    url: typeof comment.url === "string" ? comment.url : null,
    body: formattedBody,
  };
}

export async function cleanupFactoryPullRequestWorktree(
  repoRoot: string,
  prNumber: number
): Promise<void> {
  const worktreePath = resolveReviewWorktreePath(repoRoot, prNumber);
  await removeWorktreeIfPresent(repoRoot, worktreePath);
}

function parsePositiveInt(raw: string | undefined, label: string): number {
  if (!raw || !/^\d+$/.test(raw)) {
    throw new Error(`Invalid ${label}: expected a positive integer.`);
  }
  const value = Number.parseInt(raw, 10);
  if (value <= 0) {
    throw new Error(`Invalid ${label}: expected a positive integer.`);
  }
  return value;
}

function readFlagValue(
  args: readonly string[],
  flag: string
): string | undefined {
  const index = args.indexOf(flag);
  if (index < 0 || index + 1 >= args.length) {
    return undefined;
  }
  return args[index + 1];
}

function printUsage(): void {
  console.log(
    [
      "Usage: node factory/review-threads.ts <command> [options]",
      "",
      "Commands:",
      "  lock-acquire [--json]                       Acquire single-invocation lock",
      "  lock-release --run-id <runId>               Release single-invocation lock",
      "  list [--json]                               List open factory PRs and classified unresolved threads",
      "  checkout <prNumber> [--json]                Check out an open factory PR in an isolated worktree",
      "  push <prNumber> [--message <msg>]           Run check brake, commit if needed, and push fixes to PR branch",
      "  reply <threadId> (--body <text>|--outdated) Post a <!-- factory-fix --> thread reply (never resolves)",
      "  cleanup <prNumber>                          Remove the isolated review worktree for a PR",
      "  --help                                      Show this help message",
    ].join("\n")
  );
}

export async function resolveReviewThreadsGitHubToken(
  repoRoot: string,
  options: Omit<ResolveOptionalFactoryGitHubTokenOptions, "keychain"> & {
    config?: FactoryConfig;
  } = {}
): Promise<string | undefined> {
  const { config: providedConfig, ...resolverOptions } = options;
  const config = providedConfig ?? (await loadConfig(repoRoot));
  return resolveOptionalFactoryGitHubTokenWithKeychain({
    env: process.env,
    ...resolverOptions,
    keychain: config.githubTokenKeychain,
  });
}

async function main(): Promise<void> {
  const [command, ...rest] = process.argv.slice(2);
  const asJson = rest.includes("--json");

  if (!command || command === "--help" || command === "-h") {
    printUsage();
    return;
  }

  if (command === "lock-acquire") {
    const config = await loadConfig(REPO_ROOT);
    const lockPath = resolveReviewLockPath(REPO_ROOT);
    const runId = createReviewRunId();
    const record = await acquireReviewThreadsLock(lockPath, runId, {
      ttlMs: config.timeLimitMinutes * 60 * 1000,
    });
    if (asJson) {
      console.log(JSON.stringify({ ...record, lockPath }, null, 2));
    } else {
      console.log(`Acquired review-threads lock: runId=${record.runId}`);
    }
    return;
  }

  if (command === "lock-release") {
    const runId = readFlagValue(rest, "--run-id");
    if (!runId) {
      throw new Error("Missing required --run-id <runId> for lock-release.");
    }
    await releaseReviewThreadsLock(resolveReviewLockPath(REPO_ROOT), runId);
    console.log(`Released review-threads lock: runId=${runId}`);
    return;
  }

  if (command === "list") {
    const token = await resolveReviewThreadsGitHubToken(REPO_ROOT);
    const reports = await listFactoryReviewReports(REPO_ROOT, token);
    if (asJson) {
      console.log(JSON.stringify(reports, null, 2));
    } else {
      console.log(formatReviewThreadsSummary(reports, DEFAULT_MAX_FIX_ROUNDS));
    }
    return;
  }

  if (command === "checkout") {
    const prNumber = parsePositiveInt(rest[0], "prNumber");
    const token = await resolveReviewThreadsGitHubToken(REPO_ROOT);
    const result = await checkoutFactoryPullRequest({
      repoRoot: REPO_ROOT,
      prNumber,
      token,
    });
    if (asJson) {
      console.log(JSON.stringify(result, null, 2));
    } else {
      console.log(
        `Checked out PR #${result.pullRequest.number} (${result.pullRequest.headRefName}) at ${result.worktreePath}`
      );
    }
    return;
  }

  if (command === "push") {
    const prNumber = parsePositiveInt(rest[0], "prNumber");
    const message = readFlagValue(rest, "--message");
    const token = await resolveReviewThreadsGitHubToken(REPO_ROOT);
    const result = await pushFactoryPullRequestFixes({
      repoRoot: REPO_ROOT,
      prNumber,
      message,
      token,
    });
    console.log(
      `Pushed fixes for PR #${result.pullRequest.number} (${result.pullRequest.headRefName}).`
    );
    return;
  }

  if (command === "reply") {
    const threadId = rest[0];
    if (!threadId || threadId.startsWith("--")) {
      throw new Error("Missing required <threadId> argument for reply.");
    }
    const outdated = rest.includes("--outdated");
    const body = readFlagValue(rest, "--body");
    if (outdated && body !== undefined) {
      throw new Error("Pass either --outdated or --body <text>, not both.");
    }
    if (!outdated && body === undefined) {
      throw new Error("Missing required --body <text> or --outdated flag.");
    }
    const config = await loadConfig(REPO_ROOT);
    const token = await resolveReviewThreadsGitHubToken(REPO_ROOT, { config });
    const result = await replyToReviewThread({
      cwd: REPO_ROOT,
      threadId,
      body,
      outdated,
      token,
      branchPrefix: config.branchPrefix,
    });
    if (asJson) {
      console.log(JSON.stringify(result, null, 2));
    } else {
      console.log(
        `Replied to thread ${result.threadId} (comment ${result.commentId}${result.url ? `: ${result.url}` : ""}).`
      );
    }
    return;
  }

  if (command === "cleanup") {
    const prNumber = parsePositiveInt(rest[0], "prNumber");
    await cleanupFactoryPullRequestWorktree(REPO_ROOT, prNumber);
    console.log(`Cleaned up review worktree for PR #${prNumber}.`);
    return;
  }

  console.error(`Unknown review-threads command: ${command}`);
  printUsage();
  process.exitCode = 1;
}

function isDirectExecution(): boolean {
  const entryPath = process.argv[1];
  if (!entryPath) {
    return false;
  }
  try {
    return (
      fsSync.realpathSync(entryPath) ===
      fsSync.realpathSync(fileURLToPath(import.meta.url))
    );
  } catch {
    return (
      path.resolve(entryPath) === path.resolve(fileURLToPath(import.meta.url))
    );
  }
}

if (isDirectExecution()) {
  main().catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`review-threads error: ${message}`);
    process.exitCode = 1;
  });
}
