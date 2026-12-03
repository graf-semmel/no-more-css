import { execFile, spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import {
  commitAllIfNeeded,
  createFreshWorktree,
  fetchOriginMain,
  getChangedFiles,
  getOriginRemoteUrl,
  listOriginMainTicketPaths,
  pushBranch,
  readFileFromOriginMain,
  removeWorktreeIfPresent,
} from "./git.ts";
import {
  PR_BODY_RELATIVE_PATH,
  buildHttpsGitHubUrl,
  createPullRequest,
  listClosedUnmergedPullRequests,
  listOpenPullRequests,
  resolveFactoryGitHubTokenWithKeychain,
  resolveOptionalFactoryGitHubTokenWithKeychain,
  resolvePullRequestBody,
} from "./github.ts";
import type {
  ClosedPullRequest,
  GitHubTokenKeychainConfig,
  OpenPullRequest,
  PullRequestResult,
} from "./github.ts";
import {
  createLiveRunRecorder,
  readLiveRunStatus,
  runAgyWithLiveLogs,
} from "./observability.ts";
import type {
  LiveRunStatus,
  RunAgyResult,
  RunAgyWithLiveLogsOptions,
} from "./observability.ts";
import {
  evaluateQueue,
  formatFactoryStatus,
  selectNextRunnableTicket,
} from "./queue.ts";
import type { ActiveRunInfo, QueueEntry, TicketStateNote } from "./queue.ts";
import {
  assertAllowedTicketStateTransition,
  clearWaitingForQuotaTicketNote,
  readFactoryState,
  readLocalTicketNotes,
  resolveTicketSelector,
  saveBlockedTicketNote,
  saveUnblockedTicketState,
  saveWaitingForQuotaNote,
} from "./state.ts";
import type { TicketState } from "./state.ts";
import {
  findDisallowedTicketChanges,
  parseTicket,
  setTicketStatusDone,
} from "./tickets.ts";
import type { Ticket } from "./tickets.ts";

export { readLocalTicketNotes };

const execFileAsync = promisify(execFile);

export interface FactoryConfig {
  models: {
    implement: string;
    fixReviewThreads: string;
    fallback: string;
  };
  timeLimitMinutes: number;
  branchPrefix: string;
  checkCommand: string;
  githubTokenKeychain?: GitHubTokenKeychainConfig;
  sandbox: {
    mode: string;
    enableTerminalSandbox: boolean;
    toolPermission: string;
    extraAllowedPermissions: string[];
  };
}

export interface LockRecord {
  pid: number;
  runId: string;
  startedAt: string;
}

export interface DeniedAction {
  action: string;
  displayName: string | null;
}

export interface AgyResultSummary {
  status: string;
  finishedReason: string | null;
  error: string | null;
  deniedActions: DeniedAction[];
  conversationId: string | null;
  durationSeconds: number | null;
}

export interface AgyStderrError {
  shortError: string | null;
  status: string | null;
  code: number | string | null;
  reason: string | null;
  retryable: boolean | null;
  raw: Record<string, unknown>;
}

export type ModelQuotaGroup = "gemini" | "claude-gpt" | "unknown";

export interface UsageQuotaProbeResult {
  exhausted: boolean;
  reason: string | null;
}

export interface ClassifyAgyRunInput {
  exitCode: number;
  timedOut: boolean;
  forcedKill: boolean;
  summary: AgyResultSummary;
  stderrOutput: string;
  usageProbe?: UsageQuotaProbeResult | null;
}

export type AgyRunClassification =
  | { kind: "success" }
  | { kind: "timeout"; reason: string }
  | { kind: "quota"; reason: string }
  | { kind: "blocked"; reason: string };

export interface BuildAgyArgsOptions {
  prompt: string;
  worktreeRealpath: string;
  config: FactoryConfig;
}

export interface CompletedTicketRun {
  ticket: Ticket;
  pullRequest: PullRequestResult;
  runId: string;
}

export interface QueueSnapshot {
  tickets: Ticket[];
  openPullRequests: OpenPullRequest[];
  closedPullRequests?: ClosedPullRequest[];
  localNotes: Record<string, TicketStateNote>;
  ignoredClosedPrs?: Record<string, number[]>;
}

export interface RunSerialQueueLoopOptions {
  loadSnapshot: () => Promise<QueueSnapshot>;
  executeTicket: (ticket: Ticket) => Promise<CompletedTicketRun>;
}

export interface StartFactoryResult {
  status: "idle" | "completed" | "waiting_for_quota";
  runs: CompletedTicketRun[];
  haltedTicket?: Ticket;
  reason?: string;
}

export interface FactoryStatusResult {
  entries: QueueEntry[];
  activeRun: ActiveRunInfo | null;
  liveStatus: LiveRunStatus | null;
  formatted: string;
}

export interface UnblockTicketResult {
  ticket: Ticket;
  clearedNote: boolean;
  ignoredPrNumbers: number[];
  resultingState: TicketState;
  resultingReason: string | null;
}

export interface ExecuteTicketOptions {
  repoRoot: string;
  config: FactoryConfig;
  githubToken: string;
  ticket: Ticket;
  stateDir: string;
  logsDir: string;
  initialState?: "ready" | "waiting for quota";
  deps?: TicketExecutionDeps;
}

export interface TicketExecutionDeps {
  createWorktree: (
    repoRoot: string,
    worktreePath: string,
    branchName: string
  ) => Promise<string>;
  removeWorktree: (repoRoot: string, worktreePath: string) => Promise<void>;
  runAgy: (
    args: readonly string[],
    options: RunAgyWithLiveLogsOptions
  ) => Promise<RunAgyResult>;
  probeQuota: (options: {
    cwd: string;
    env: NodeJS.ProcessEnv;
    model: string;
  }) => Promise<UsageQuotaProbeResult>;
  runCheck: (
    command: string,
    options: {
      cwd: string;
      env: NodeJS.ProcessEnv;
      stdoutLogPath: string;
      stderrLogPath: string;
    }
  ) => Promise<number>;
  getChangedFiles: (worktreePath: string) => Promise<string[]>;
  commitAll: (worktreePath: string, message: string) => Promise<boolean>;
  getOriginRemoteUrl: (repoRoot: string) => Promise<string>;
  pushBranch: (
    worktreePath: string,
    branchName: string,
    httpsRemoteUrl: string,
    githubToken: string
  ) => Promise<void>;
  createPullRequest: (options: {
    cwd: string;
    head: string;
    base: string;
    title: string;
    bodyFilePath: string;
    token: string;
  }) => Promise<PullRequestResult>;
}

export interface UnblockTicketDeps {
  loadTickets: () => Promise<Ticket[]>;
  listOpenPrs?: () => Promise<OpenPullRequest[]>;
  listClosedUnmergedPrs: (branchName: string) => Promise<ClosedPullRequest[]>;
  getActiveRun?: () => Promise<ActiveRunInfo | null>;
}

export class RunHaltedError extends Error {
  readonly outcome: "blocked" | "waiting for quota";
  readonly reason: string;
  readonly logPath: string;

  constructor(
    outcome: "blocked" | "waiting for quota",
    reason: string,
    logPath: string
  ) {
    super(reason);
    this.name = "RunHaltedError";
    this.outcome = outcome;
    this.reason = reason;
    this.logPath = logPath;
  }
}

const LOCK_FILENAME = "lock.json";
const USAGE_PROBE_TIMEOUT_MS = 15_000;
const USAGE_PROBE_MAX_BUFFER_BYTES = 2 * 1024 * 1024;
const QUOTA_ERROR_TEXT_PATTERN =
  /\b(?:RESOURCE_EXHAUSTED|429)\b|quota\s*(?:exceeded|exhausted|limit|reached|depleted)|AI credits balance is too low|insufficient(?:\s+AI)?\s+credits|credits\s*(?:exhausted|depleted)/i;
const SECRET_ENV_NAME_PATTERN =
  /(?:^|_)(?:TOKEN|SECRET|PASSWORD|PASSWD|API_KEY|PRIVATE_KEY|ACCESS_KEY|PAT|CREDENTIAL|CREDENTIALS|AUTH_TOKEN)(?:$|_)/i;
const EXPLICIT_STRIPPED_ENV_KEYS = new Set([
  "GITHUB_TOKEN",
  "GH_TOKEN",
  "FACTORY_GITHUB_TOKEN",
  "GITHUB_PAT",
  "NPM_TOKEN",
  "NODE_AUTH_TOKEN",
]);

function defaultIsProcessAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) {
    return false;
  }
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
}

export async function loadConfig(repoRoot: string): Promise<FactoryConfig> {
  const configPath = path.join(repoRoot, "factory", "config.json");
  const parsed = JSON.parse(
    await fs.readFile(configPath, "utf8")
  ) as Partial<FactoryConfig>;

  if (
    !parsed.models?.implement ||
    typeof parsed.timeLimitMinutes !== "number" ||
    parsed.timeLimitMinutes <= 0 ||
    !parsed.branchPrefix ||
    !parsed.checkCommand ||
    !parsed.sandbox?.mode ||
    typeof parsed.sandbox.enableTerminalSandbox !== "boolean" ||
    !parsed.sandbox.toolPermission ||
    !Array.isArray(parsed.sandbox.extraAllowedPermissions)
  ) {
    throw new Error(`Invalid factory config at ${configPath}`);
  }

  let githubTokenKeychain: GitHubTokenKeychainConfig | undefined;
  if (parsed.githubTokenKeychain !== undefined) {
    const rawKeychain = parsed.githubTokenKeychain as unknown;
    if (
      typeof rawKeychain !== "object" ||
      rawKeychain === null ||
      Array.isArray(rawKeychain)
    ) {
      throw new Error(
        `Invalid factory config at ${configPath}: githubTokenKeychain must be an object`
      );
    }
    const candidate = rawKeychain as Partial<GitHubTokenKeychainConfig>;
    if (
      typeof candidate.service !== "string" ||
      candidate.service.trim().length === 0 ||
      typeof candidate.account !== "string" ||
      candidate.account.trim().length === 0
    ) {
      throw new Error(
        `Invalid factory config at ${configPath}: githubTokenKeychain.service and account must be non-empty strings`
      );
    }
    githubTokenKeychain = {
      service: candidate.service.trim(),
      account: candidate.account.trim(),
    };
  }

  return {
    ...(parsed as FactoryConfig),
    ...(githubTokenKeychain ? { githubTokenKeychain } : {}),
  };
}

export async function readActiveLock(
  lockPath: string,
  isProcessAlive: (pid: number) => boolean = defaultIsProcessAlive
): Promise<LockRecord | null> {
  try {
    const parsed = JSON.parse(
      await fs.readFile(lockPath, "utf8")
    ) as Partial<LockRecord>;
    if (
      typeof parsed.pid === "number" &&
      typeof parsed.runId === "string" &&
      typeof parsed.startedAt === "string" &&
      isProcessAlive(parsed.pid)
    ) {
      return {
        pid: parsed.pid,
        runId: parsed.runId,
        startedAt: parsed.startedAt,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export async function acquireLock(
  lockPath: string,
  runId: string,
  isProcessAlive: (pid: number) => boolean = defaultIsProcessAlive
): Promise<LockRecord> {
  await fs.mkdir(path.dirname(lockPath), { recursive: true });
  const record: LockRecord = {
    pid: process.pid,
    runId,
    startedAt: new Date().toISOString(),
  };

  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const handle = await fs.open(lockPath, "wx");
      try {
        await handle.writeFile(JSON.stringify(record, null, 2) + "\n", "utf8");
      } finally {
        await handle.close();
      }
      return record;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") {
        throw error;
      }

      const active = await readActiveLock(lockPath, isProcessAlive);
      if (active) {
        throw new Error(
          `Another factory run is already running (PID ${active.pid}, runId ${active.runId}).`
        );
      }

      await fs.rm(lockPath, { force: true });
    }
  }

  throw new Error(`Failed to acquire factory lock at ${lockPath}`);
}

export async function releaseLock(
  lockPath: string,
  runId: string
): Promise<void> {
  try {
    const parsed = JSON.parse(
      await fs.readFile(lockPath, "utf8")
    ) as Partial<LockRecord>;
    if (parsed.runId === runId) {
      await fs.rm(lockPath, { force: true });
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      throw error;
    }
  }
}

export function resolveActiveRunInfo(
  activeLock: LockRecord | null,
  liveStatus: LiveRunStatus | null
): ActiveRunInfo | null {
  if (!activeLock) {
    return null;
  }
  if (
    liveStatus &&
    liveStatus.pid === activeLock.pid &&
    liveStatus.finishedAt === null
  ) {
    return {
      runId: liveStatus.runId,
      pid: activeLock.pid,
      ticketId: liveStatus.ticketId,
      startedAt: liveStatus.startedAt,
    };
  }
  return {
    runId: activeLock.runId,
    pid: activeLock.pid,
    ticketId: null,
    startedAt: activeLock.startedAt,
  };
}

export function sanitizeAgentEnv(
  baseEnv: NodeJS.ProcessEnv,
  runId: string
): NodeJS.ProcessEnv {
  const sanitized: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(baseEnv)) {
    if (
      value === undefined ||
      EXPLICIT_STRIPPED_ENV_KEYS.has(key.toUpperCase()) ||
      SECRET_ENV_NAME_PATTERN.test(key)
    ) {
      continue;
    }
    sanitized[key] = value;
  }
  sanitized.FACTORY_RUN_ID = runId;
  return sanitized;
}

export function buildAgyArgs(options: BuildAgyArgsOptions): string[] {
  const { prompt, worktreeRealpath, config } = options;
  const settings = {
    enableTerminalSandbox: config.sandbox.enableTerminalSandbox,
    toolPermission: config.sandbox.toolPermission,
    trustedWorkspaces: [worktreeRealpath],
    permissions: {
      allow: [
        `write_file(${worktreeRealpath})`,
        ...config.sandbox.extraAllowedPermissions,
      ],
    },
  };

  return [
    "-p",
    prompt,
    "--model",
    config.models.implement,
    "--mode",
    config.sandbox.mode,
    "--sandbox",
    "--output-format",
    "stream-json",
    "--print-timeout",
    `${config.timeLimitMinutes}m`,
    "--settings",
    JSON.stringify(settings),
  ];
}

interface RawAgyResultPayload {
  status?: string;
  finished_reason?: string;
  error?: string;
  denied_actions?: Array<{ action: string; display_name?: string }>;
  conversation_id?: string;
  duration_seconds?: number;
}

interface RawAgyStreamEvent extends RawAgyResultPayload {
  event?: string;
  result?: RawAgyResultPayload;
}

export function parseAgyStreamResult(ndjsonOutput: string): AgyResultSummary {
  let payload: RawAgyResultPayload | null = null;
  for (const line of ndjsonOutput.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed.startsWith("{")) {
      continue;
    }
    try {
      const parsed = JSON.parse(trimmed) as RawAgyStreamEvent;
      if (parsed.event === "result" && parsed.result) {
        payload = parsed.result;
      } else if (!parsed.event && typeof parsed.status === "string") {
        payload = parsed;
      }
    } catch {
      // Ignore non-JSON diagnostic lines.
    }
  }

  return {
    status: payload?.status ?? "UNKNOWN",
    finishedReason: payload?.finished_reason ?? null,
    error: payload?.error ?? null,
    deniedActions: Array.isArray(payload?.denied_actions)
      ? payload.denied_actions.map((item) => ({
          action: item.action,
          displayName: item.display_name ?? null,
        }))
      : [],
    conversationId: payload?.conversation_id ?? null,
    durationSeconds:
      typeof payload?.duration_seconds === "number"
        ? payload.duration_seconds
        : null,
  };
}

export function parseAgyErrorFromStderr(
  stderrOutput: string
): AgyStderrError | null {
  let parsedError: AgyStderrError | null = null;
  for (const line of stderrOutput.split(/\r?\n/)) {
    const markerIndex = line.indexOf("AGY_ERROR:");
    if (markerIndex < 0) {
      continue;
    }
    const jsonCandidate = line.slice(markerIndex + "AGY_ERROR:".length).trim();
    if (!jsonCandidate.startsWith("{")) {
      continue;
    }
    try {
      const raw = JSON.parse(jsonCandidate) as Record<string, unknown>;
      const codeValue = raw.code ?? raw.http_status ?? raw.httpStatus;
      parsedError = {
        shortError:
          typeof raw.short_error === "string" ? raw.short_error : null,
        status: typeof raw.status === "string" ? raw.status : null,
        code:
          typeof codeValue === "number" || typeof codeValue === "string"
            ? codeValue
            : null,
        reason: typeof raw.reason === "string" ? raw.reason : null,
        retryable: typeof raw.retryable === "boolean" ? raw.retryable : null,
        raw,
      };
    } catch {
      // Ignore malformed AGY_ERROR lines.
    }
  }
  return parsedError;
}

export function resolveModelQuotaGroup(model: string): ModelQuotaGroup {
  const normalized = model.trim().toLowerCase();
  if (normalized.includes("gemini") || normalized.includes("orchestrator")) {
    return "gemini";
  }
  if (normalized.includes("claude") || normalized.includes("gpt")) {
    return "claude-gpt";
  }
  return "unknown";
}

function extractNodeQuotaGroup(record: Record<string, unknown>): {
  label: string | null;
  group: ModelQuotaGroup | null;
} {
  for (const key of ["name", "group", "label", "pool", "model"]) {
    const candidate = record[key];
    if (typeof candidate === "string" && candidate.trim().length > 0) {
      const group = resolveModelQuotaGroup(candidate);
      if (group !== "unknown") {
        return { label: candidate, group };
      }
    }
  }
  if (Array.isArray(record.models)) {
    for (const modelEntry of record.models) {
      if (typeof modelEntry === "string") {
        const group = resolveModelQuotaGroup(modelEntry);
        if (group !== "unknown") {
          return { label: modelEntry, group };
        }
      }
    }
  }
  return { label: null, group: null };
}

function findExhaustedBucketInObject(
  value: unknown,
  pathPrefix: string
): string | null {
  if (Array.isArray(value)) {
    for (let index = 0; index < value.length; index += 1) {
      const hit = findExhaustedBucketInObject(
        value[index],
        `${pathPrefix}[${index}]`
      );
      if (hit) {
        return hit;
      }
    }
    return null;
  }

  if (typeof value !== "object" || value === null) {
    return null;
  }

  const record = value as Record<string, unknown>;
  const fraction = record.remaining_fraction ?? record.remainingFraction;
  if (typeof fraction === "number" && fraction <= 0) {
    const bucketName =
      typeof record.window === "string"
        ? record.window
        : typeof record.name === "string"
          ? record.name
          : pathPrefix || "quota bucket";
    return `${bucketName} remaining_fraction=${fraction}`;
  }

  for (const [key, child] of Object.entries(record)) {
    const nextPath = pathPrefix ? `${pathPrefix}.${key}` : key;
    const hit = findExhaustedBucketInObject(child, nextPath);
    if (hit) {
      return hit;
    }
  }

  return null;
}

function inspectUsageNode(
  node: unknown,
  targetGroup: ModelQuotaGroup,
  inheritedGroupMatch: boolean | null
): UsageQuotaProbeResult {
  if (Array.isArray(node)) {
    for (const item of node) {
      const result = inspectUsageNode(item, targetGroup, inheritedGroupMatch);
      if (result.exhausted) {
        return result;
      }
    }
    return { exhausted: false, reason: null };
  }

  if (typeof node !== "object" || node === null) {
    return { exhausted: false, reason: null };
  }

  const record = node as Record<string, unknown>;
  const detected = extractNodeQuotaGroup(record);

  let isMatchingGroup = inheritedGroupMatch;
  if (detected.group !== null) {
    isMatchingGroup =
      targetGroup === "unknown" || detected.group === targetGroup;
  }

  if (isMatchingGroup === false) {
    return { exhausted: false, reason: null };
  }

  if (isMatchingGroup === true) {
    const hit = findExhaustedBucketInObject(
      record,
      detected.label ?? targetGroup
    );
    if (hit) {
      return {
        exhausted: true,
        reason: `Quota exhausted in /usage probe (${hit})`,
      };
    }
    return { exhausted: false, reason: null };
  }

  // Only treat an unlabelled direct fraction as exhausted when no specific
  // model group could be inferred from the active model slug.
  if (targetGroup === "unknown") {
    const directFraction =
      record.remaining_fraction ?? record.remainingFraction;
    if (typeof directFraction === "number" && directFraction <= 0) {
      return {
        exhausted: true,
        reason: `Quota exhausted in /usage probe (remaining_fraction=${directFraction})`,
      };
    }
  }

  for (const [key, child] of Object.entries(record)) {
    const keyGroup = resolveModelQuotaGroup(key);
    const childMatch =
      keyGroup === "unknown"
        ? null
        : targetGroup === "unknown" || keyGroup === targetGroup;
    const result = inspectUsageNode(child, targetGroup, childMatch);
    if (result.exhausted) {
      return result;
    }
  }

  return { exhausted: false, reason: null };
}

export function isQuotaExhaustedInUsageJson(
  usageJson: string,
  model: string
): UsageQuotaProbeResult {
  const trimmed = usageJson.trim();
  if (!trimmed.startsWith("{") && !trimmed.startsWith("[")) {
    return { exhausted: false, reason: null };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return { exhausted: false, reason: null };
  }

  const targetGroup = resolveModelQuotaGroup(model);
  if (
    typeof parsed === "object" &&
    parsed !== null &&
    !Array.isArray(parsed) &&
    typeof (parsed as Record<string, unknown>).response === "string"
  ) {
    const innerResponse = (
      (parsed as Record<string, unknown>).response as string
    ).trim();
    if (innerResponse.startsWith("{") || innerResponse.startsWith("[")) {
      const innerResult = isQuotaExhaustedInUsageJson(innerResponse, model);
      if (innerResult.exhausted) {
        return innerResult;
      }
    }
  }

  return inspectUsageNode(parsed, targetGroup, null);
}

export async function probeAgyUsageQuota(options: {
  cwd: string;
  env: NodeJS.ProcessEnv;
  model: string;
}): Promise<UsageQuotaProbeResult> {
  try {
    const { stdout } = await execFileAsync(
      "agy",
      ["-p", "/usage", "--output-format", "json"],
      {
        cwd: options.cwd,
        env: options.env,
        timeout: USAGE_PROBE_TIMEOUT_MS,
        maxBuffer: USAGE_PROBE_MAX_BUFFER_BYTES,
      }
    );
    return isQuotaExhaustedInUsageJson(stdout, options.model);
  } catch {
    return { exhausted: false, reason: null };
  }
}

export function classifyAgyRunOutcome(
  input: ClassifyAgyRunInput
): AgyRunClassification {
  const agyError = parseAgyErrorFromStderr(input.stderrOutput);

  if (input.timedOut) {
    const termination = input.forcedKill
      ? "terminated with SIGKILL after SIGTERM grace period"
      : "terminated with SIGTERM";
    return {
      kind: "timeout",
      reason: `Agent run timed out (${termination})`,
    };
  }

  if (
    input.summary.finishedReason === "print_timeout" ||
    agyError?.reason === "print_timeout" ||
    agyError?.status === "DEADLINE_EXCEEDED"
  ) {
    return {
      kind: "timeout",
      reason: `Agent run timed out (${agyError?.shortError ?? "print_timeout"})`,
    };
  }

  const isTurnOrStatusError =
    input.exitCode === 3 || input.summary.status === "ERROR";

  if (isTurnOrStatusError) {
    const statusUpper = agyError?.status?.toUpperCase() ?? "";
    const codeStr = agyError?.code !== null ? String(agyError?.code) : "";
    const combinedErrorText = [
      agyError?.shortError ?? "",
      input.summary.error ?? "",
      agyError ? JSON.stringify(agyError.raw) : "",
    ]
      .filter((part) => part.length > 0)
      .join(" | ");

    if (
      statusUpper === "RESOURCE_EXHAUSTED" ||
      codeStr === "429" ||
      QUOTA_ERROR_TEXT_PATTERN.test(combinedErrorText)
    ) {
      const detail =
        agyError?.shortError ??
        input.summary.error ??
        agyError?.status ??
        "RESOURCE_EXHAUSTED";
      return {
        kind: "quota",
        reason: `Quota exhausted: ${detail}`,
      };
    }

    if (input.usageProbe?.exhausted) {
      return {
        kind: "quota",
        reason: input.usageProbe.reason ?? "Quota exhausted (/usage probe)",
      };
    }
  }

  if (input.summary.deniedActions.length > 0) {
    const deniedList = input.summary.deniedActions
      .map((item) => item.action)
      .join(", ");
    return {
      kind: "blocked",
      reason: `Agent run had denied actions (${deniedList})`,
    };
  }

  if (input.exitCode !== 0 || input.summary.status !== "SUCCESS") {
    const detail =
      agyError?.shortError ??
      input.summary.error ??
      input.summary.finishedReason ??
      "unknown";
    return {
      kind: "blocked",
      reason: `Agent run failed (exitCode=${input.exitCode}, status=${input.summary.status}, detail=${detail})`,
    };
  }

  return { kind: "success" };
}

function buildImplementPrompt(ticket: Ticket, checkCommand: string): string {
  const specInstruction = ticket.specPath
    ? `Read the spec at \`${ticket.specPath}\` and the ticket at \`${ticket.path}\`.`
    : `Read the ticket at \`${ticket.path}\`.`;

  return [
    `/implement ${ticket.path}`,
    "",
    specInstruction,
    "You are running headlessly with no human available to answer questions.",
    "Choose and state clean module seams autonomously without pausing for confirmation.",
    `Run \`${checkCommand}\` and ensure it passes before finishing.`,
    `Write a clear pull request description (following the \`pr\` skill) to \`${PR_BODY_RELATIVE_PATH}\` inside the worktree.`,
    "Do NOT modify any other ticket files under `.scratch/*/issues/`.",
    "Do NOT push branches or open pull requests; the orchestrator handles Status: done, push, and PR creation after you exit.",
  ].join("\n");
}

async function runCommandToLogs(
  command: string,
  options: {
    cwd: string;
    env: NodeJS.ProcessEnv;
    stdoutLogPath: string;
    stderrLogPath: string;
  }
): Promise<number> {
  const [stdoutHandle, stderrHandle] = await Promise.all([
    fs.open(options.stdoutLogPath, "w"),
    fs.open(options.stderrLogPath, "w"),
  ]);

  try {
    return await new Promise<number>((resolve, reject) => {
      const child = spawn(command, [], {
        cwd: options.cwd,
        env: options.env,
        shell: true,
        stdio: ["ignore", stdoutHandle.fd, stderrHandle.fd],
      });
      child.on("error", reject);
      child.on("close", (code) => resolve(code ?? 1));
    });
  } finally {
    await Promise.all([stdoutHandle.close(), stderrHandle.close()]);
  }
}

function createRunId(): string {
  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  return `${timestamp}-${crypto.randomBytes(3).toString("hex")}`;
}

interface FactoryPaths {
  stateDir: string;
  logsDir: string;
  lockPath: string;
}

function resolveFactoryPaths(repoRoot: string): FactoryPaths {
  const stateDir = path.join(repoRoot, "factory", ".state");
  return {
    stateDir,
    logsDir: path.join(repoRoot, "factory", ".logs"),
    lockPath: path.join(stateDir, LOCK_FILENAME),
  };
}

async function readTextIfPresent(filePath: string): Promise<string> {
  try {
    return await fs.readFile(filePath, "utf8");
  } catch {
    return "";
  }
}

async function readOriginMainTickets(
  repoRoot: string,
  branchPrefix: string
): Promise<Ticket[]> {
  const ticketPaths = await listOriginMainTicketPaths(repoRoot);
  return Promise.all(
    ticketPaths.map(async (ticketPath) =>
      parseTicket(
        ticketPath,
        await readFileFromOriginMain(repoRoot, ticketPath),
        branchPrefix
      )
    )
  );
}

async function fetchAndReadOriginMainTickets(
  repoRoot: string,
  config: FactoryConfig,
  githubToken?: string
): Promise<Ticket[]> {
  const httpsRemoteUrl = buildHttpsGitHubUrl(
    await getOriginRemoteUrl(repoRoot)
  );
  await fetchOriginMain(repoRoot, githubToken, httpsRemoteUrl);
  return readOriginMainTickets(repoRoot, config.branchPrefix);
}

async function loadQueueSnapshot(
  repoRoot: string,
  config: FactoryConfig,
  stateDir: string,
  githubToken?: string
): Promise<QueueSnapshot> {
  const httpsRemoteUrl = buildHttpsGitHubUrl(
    await getOriginRemoteUrl(repoRoot)
  );
  await fetchOriginMain(repoRoot, githubToken, httpsRemoteUrl);
  const [tickets, openPullRequests, closedPullRequests, factoryState] =
    await Promise.all([
      readOriginMainTickets(repoRoot, config.branchPrefix),
      listOpenPullRequests({ cwd: repoRoot, token: githubToken }),
      listClosedUnmergedPullRequests({ cwd: repoRoot, token: githubToken }),
      readFactoryState(stateDir),
    ]);

  return {
    tickets,
    openPullRequests,
    closedPullRequests,
    localNotes: factoryState.notes,
    ignoredClosedPrs: factoryState.ignoredClosedPrs,
  };
}

function mergeOpenedPullRequests(
  remotePullRequests: readonly OpenPullRequest[],
  openedLocally: readonly OpenPullRequest[]
): OpenPullRequest[] {
  if (openedLocally.length === 0) {
    return [...remotePullRequests];
  }
  const seenBranches = new Set(remotePullRequests.map((pr) => pr.headRefName));
  const merged = [...remotePullRequests];
  for (const localPr of openedLocally) {
    if (!seenBranches.has(localPr.headRefName)) {
      merged.push(localPr);
      seenBranches.add(localPr.headRefName);
    }
  }
  return merged;
}

export async function runSerialQueueLoop(
  options: RunSerialQueueLoopOptions
): Promise<StartFactoryResult> {
  const runs: CompletedTicketRun[] = [];
  const openedLocally: OpenPullRequest[] = [];

  while (true) {
    const snapshot = await options.loadSnapshot();
    const openPullRequests = mergeOpenedPullRequests(
      snapshot.openPullRequests,
      openedLocally
    );
    const entries = evaluateQueue({
      tickets: snapshot.tickets,
      openPullRequests,
      closedPullRequests: snapshot.closedPullRequests ?? [],
      ignoredClosedPrs: snapshot.ignoredClosedPrs ?? {},
      activeRun: null,
      localNotes: snapshot.localNotes,
    });

    const nextEntry = selectNextRunnableTicket(entries);
    if (!nextEntry) {
      return {
        status: runs.length > 0 ? "completed" : "idle",
        runs,
      };
    }

    try {
      const completedRun = await options.executeTicket(nextEntry.ticket);
      runs.push(completedRun);
      openedLocally.push({
        number: completedRun.pullRequest.number,
        headRefName: completedRun.ticket.branch,
        url: completedRun.pullRequest.url,
        title: completedRun.ticket.title,
      });
    } catch (error) {
      if (
        error instanceof RunHaltedError &&
        error.outcome === "waiting for quota"
      ) {
        return {
          status: "waiting_for_quota",
          runs,
          haltedTicket: nextEntry.ticket,
          reason: error.reason,
        };
      }
      throw error;
    }
  }
}

const DEFAULT_TICKET_EXECUTION_DEPS: TicketExecutionDeps = {
  createWorktree: createFreshWorktree,
  removeWorktree: removeWorktreeIfPresent,
  runAgy: runAgyWithLiveLogs,
  probeQuota: probeAgyUsageQuota,
  runCheck: runCommandToLogs,
  getChangedFiles,
  commitAll: commitAllIfNeeded,
  getOriginRemoteUrl,
  pushBranch,
  createPullRequest,
};

export async function executeTicketWithDeps(
  options: ExecuteTicketOptions
): Promise<CompletedTicketRun> {
  const { repoRoot, config, githubToken, ticket, stateDir, logsDir } = options;
  const deps = options.deps ?? DEFAULT_TICKET_EXECUTION_DEPS;
  const initialState = options.initialState ?? "ready";
  assertAllowedTicketStateTransition(initialState, "in progress");

  const runId = createRunId();
  const recorder = createLiveRunRecorder({
    logsDir,
    runId,
    ticket,
    model: config.models.implement,
  });
  await recorder.start();
  await clearWaitingForQuotaTicketNote(stateDir, ticket.id);

  const worktreePath = path.join(
    repoRoot,
    "factory",
    ".worktrees",
    ticket.id.replace(/[^a-z0-9._-]+/gi, "-")
  );

  try {
    console.log(`Selected ticket ${ticket.id} (${ticket.path})`);

    const worktreeRealpath = await deps.createWorktree(
      repoRoot,
      worktreePath,
      ticket.branch
    );

    const prompt = buildImplementPrompt(ticket, config.checkCommand);
    const agyArgs = buildAgyArgs({ prompt, worktreeRealpath, config });
    const agentEnv = sanitizeAgentEnv(process.env, runId);

    await recorder.setPhase(
      "running_agent",
      `Running headless agy (${config.models.implement})`
    );
    console.log(
      `Running headless agy (${config.models.implement}) in ${worktreeRealpath}...`
    );

    const agyResult = await deps.runAgy(agyArgs, {
      cwd: worktreeRealpath,
      env: agentEnv,
      recorder,
      timeoutMs: config.timeLimitMinutes * 60_000,
    });

    const [stdoutOutput, stderrOutput] = await Promise.all([
      readTextIfPresent(recorder.paths.stdoutLogPath),
      readTextIfPresent(recorder.paths.stderrLogPath),
    ]);
    const summary = parseAgyStreamResult(stdoutOutput);

    let classification = classifyAgyRunOutcome({
      exitCode: agyResult.exitCode,
      timedOut: agyResult.timedOut,
      forcedKill: agyResult.forcedKill,
      summary,
      stderrOutput,
    });

    const shouldProbeUsageQuota =
      classification.kind === "blocked" &&
      summary.deniedActions.length === 0 &&
      (agyResult.exitCode === 3 ||
        (summary.status === "ERROR" && agyResult.exitCode !== 1));

    if (shouldProbeUsageQuota) {
      const usageProbe = await deps.probeQuota({
        cwd: worktreeRealpath,
        env: agentEnv,
        model: config.models.implement,
      });
      classification = classifyAgyRunOutcome({
        exitCode: agyResult.exitCode,
        timedOut: agyResult.timedOut,
        forcedKill: agyResult.forcedKill,
        summary,
        stderrOutput,
        usageProbe,
      });
    }

    if (classification.kind === "timeout") {
      throw new RunHaltedError(
        "blocked",
        `${classification.reason} (limit: ${config.timeLimitMinutes}m)`,
        recorder.paths.stderrLogPath
      );
    }
    if (classification.kind === "quota") {
      throw new RunHaltedError(
        "waiting for quota",
        classification.reason,
        recorder.paths.stderrLogPath
      );
    }
    if (classification.kind === "blocked") {
      throw new RunHaltedError(
        "blocked",
        classification.reason,
        recorder.paths.stderrLogPath
      );
    }

    await recorder.setPhase(
      "running_check",
      `Running check brake: ${config.checkCommand}`
    );
    console.log(`Running check brake: ${config.checkCommand}`);
    const checkExitCode = await deps.runCheck(config.checkCommand, {
      cwd: worktreeRealpath,
      env: agentEnv,
      stdoutLogPath: recorder.paths.checkStdoutLogPath,
      stderrLogPath: recorder.paths.checkStderrLogPath,
    });
    if (checkExitCode !== 0) {
      throw new RunHaltedError(
        "blocked",
        `Check command failed with exit code ${checkExitCode}`,
        recorder.paths.checkStderrLogPath
      );
    }

    const disallowedTickets = findDisallowedTicketChanges(
      await deps.getChangedFiles(worktreeRealpath),
      ticket.path
    );
    if (disallowedTickets.length > 0) {
      throw new RunHaltedError(
        "blocked",
        `Agent modified disallowed ticket file(s): ${disallowedTickets.join(", ")}`,
        recorder.paths.stdoutLogPath
      );
    }

    await recorder.setPhase(
      "publishing_pr",
      "Updating ticket status, pushing branch, and opening PR"
    );

    const targetTicketFullPath = path.join(worktreeRealpath, ticket.path);
    const updatedTicket = setTicketStatusDone(
      await fs.readFile(targetTicketFullPath, "utf8")
    );
    await fs.writeFile(targetTicketFullPath, updatedTicket, "utf8");

    await deps.commitAll(
      worktreeRealpath,
      `feat(${ticket.spec}): ${ticket.title}`
    );

    const httpsRemoteUrl = buildHttpsGitHubUrl(
      await deps.getOriginRemoteUrl(repoRoot)
    );
    await deps.pushBranch(
      worktreeRealpath,
      ticket.branch,
      httpsRemoteUrl,
      githubToken
    );

    await fs.writeFile(
      recorder.paths.prBodyPath,
      await resolvePullRequestBody(worktreeRealpath, ticket),
      "utf8"
    );

    const pullRequest = await deps.createPullRequest({
      cwd: worktreeRealpath,
      head: ticket.branch,
      base: "main",
      title: ticket.title,
      bodyFilePath: recorder.paths.prBodyPath,
      token: githubToken,
    });

    assertAllowedTicketStateTransition("in progress", "in review");
    await recorder.complete(pullRequest.url);
    console.log(`Opened PR #${pullRequest.number}: ${pullRequest.url}`);
    return { ticket, pullRequest, runId };
  } catch (error) {
    const halted =
      error instanceof RunHaltedError
        ? error
        : new RunHaltedError(
            "blocked",
            error instanceof Error ? error.message : String(error),
            recorder.paths.stderrLogPath
          );

    assertAllowedTicketStateTransition("in progress", halted.outcome);
    if (halted.outcome === "waiting for quota") {
      await saveWaitingForQuotaNote(stateDir, ticket.id, {
        reason: halted.reason,
        logPath: halted.logPath,
      });
    } else {
      await saveBlockedTicketNote(stateDir, ticket.id, {
        reason: halted.reason,
        logPath: halted.logPath,
      });
    }

    await recorder.fail(halted.reason);
    throw halted;
  } finally {
    try {
      await deps.removeWorktree(repoRoot, worktreePath);
    } catch {
      // Never mask the run outcome if worktree cleanup fails.
    }
  }
}

export async function unblockTicketWithDeps(
  stateDir: string,
  ticketSelector: string,
  deps: UnblockTicketDeps
): Promise<UnblockTicketResult> {
  const tickets = await deps.loadTickets();
  const ticket = resolveTicketSelector(tickets, ticketSelector);

  const [previousState, openPrs, closedPrs, activeRun] = await Promise.all([
    readFactoryState(stateDir),
    deps.listOpenPrs ? deps.listOpenPrs() : Promise.resolve([]),
    deps.listClosedUnmergedPrs(ticket.branch),
    deps.getActiveRun ? deps.getActiveRun() : Promise.resolve(null),
  ]);

  const beforeEntries = evaluateQueue({
    tickets,
    openPullRequests: openPrs,
    closedPullRequests: closedPrs,
    ignoredClosedPrs: previousState.ignoredClosedPrs,
    activeRun,
    localNotes: previousState.notes,
  });
  const currentEntry = beforeEntries.find(
    (entry) => entry.ticket.id === ticket.id
  );
  const currentState: TicketState = currentEntry?.state ?? "blocked";

  if (currentState === "draft") {
    throw new Error(
      `Ticket ${ticket.id} is in draft on origin/main; flip Status: ready in the ticket file rather than running factory unblock.`
    );
  }
  if (currentState !== "ready") {
    assertAllowedTicketStateTransition(currentState, "ready");
  }

  const clearedNote = Boolean(previousState.notes[ticket.id]);
  const closedPrNumbers = closedPrs
    .filter((pr) => pr.headRefName === ticket.branch && pr.mergedAt === null)
    .map((pr) => pr.number);

  const nextState = await saveUnblockedTicketState(
    stateDir,
    ticket.id,
    closedPrNumbers
  );

  const afterEntries = evaluateQueue({
    tickets,
    openPullRequests: openPrs,
    closedPullRequests: closedPrs,
    ignoredClosedPrs: nextState.ignoredClosedPrs,
    activeRun,
    localNotes: nextState.notes,
  });
  const afterEntry = afterEntries.find(
    (entry) => entry.ticket.id === ticket.id
  );

  return {
    ticket,
    clearedNote,
    ignoredPrNumbers: nextState.ignoredClosedPrs[ticket.id] ?? [],
    resultingState: afterEntry?.state ?? "ready",
    resultingReason: afterEntry?.reason ?? null,
  };
}

export async function unblockTicket(
  repoRoot: string,
  ticketSelector: string
): Promise<UnblockTicketResult> {
  const config = await loadConfig(repoRoot);
  const { stateDir, logsDir, lockPath } = resolveFactoryPaths(repoRoot);
  const githubToken = await resolveOptionalFactoryGitHubTokenWithKeychain({
    env: process.env,
    keychain: config.githubTokenKeychain,
  });

  return unblockTicketWithDeps(stateDir, ticketSelector, {
    loadTickets: () =>
      fetchAndReadOriginMainTickets(repoRoot, config, githubToken),
    listOpenPrs: () =>
      listOpenPullRequests({ cwd: repoRoot, token: githubToken }),
    listClosedUnmergedPrs: (branchName) =>
      listClosedUnmergedPullRequests({
        cwd: repoRoot,
        token: githubToken,
        head: branchName,
      }),
    getActiveRun: async () => {
      const [activeLock, liveStatus] = await Promise.all([
        readActiveLock(lockPath),
        readLiveRunStatus(logsDir),
      ]);
      return resolveActiveRunInfo(activeLock, liveStatus);
    },
  });
}

export async function startFactory(
  repoRoot: string
): Promise<StartFactoryResult> {
  const config = await loadConfig(repoRoot);
  const { stateDir, logsDir, lockPath } = resolveFactoryPaths(repoRoot);
  const lockRunId = createRunId();

  await acquireLock(lockPath, lockRunId);

  try {
    const githubToken = await resolveFactoryGitHubTokenWithKeychain({
      env: process.env,
      keychain: config.githubTokenKeychain,
    });
    await fs.mkdir(logsDir, { recursive: true });

    const result = await runSerialQueueLoop({
      loadSnapshot: () =>
        loadQueueSnapshot(repoRoot, config, stateDir, githubToken),
      executeTicket: (ticket) =>
        executeTicketWithDeps({
          repoRoot,
          config,
          githubToken,
          ticket,
          stateDir,
          logsDir,
        }),
    });

    if (result.status === "idle") {
      console.log("No ready unblocked tickets found on origin/main.");
    } else if (result.status === "waiting_for_quota") {
      console.log(
        `Factory paused for quota on ${result.haltedTicket?.id ?? "current ticket"}: ${result.reason ?? "quota exhausted"}. Run \`factory start\` again once quota resets.`
      );
    } else {
      console.log(
        `Queue complete: opened ${result.runs.length} pull request(s), no runnable tickets remaining.`
      );
    }

    return result;
  } finally {
    await releaseLock(lockPath, lockRunId);
  }
}

export async function getFactoryStatus(
  repoRoot: string
): Promise<FactoryStatusResult> {
  const config = await loadConfig(repoRoot);
  const { stateDir, logsDir, lockPath } = resolveFactoryPaths(repoRoot);
  const githubToken = await resolveOptionalFactoryGitHubTokenWithKeychain({
    env: process.env,
    keychain: config.githubTokenKeychain,
  });

  const [snapshot, activeLock, liveStatus] = await Promise.all([
    loadQueueSnapshot(repoRoot, config, stateDir, githubToken),
    readActiveLock(lockPath),
    readLiveRunStatus(logsDir),
  ]);

  const activeRun = resolveActiveRunInfo(activeLock, liveStatus);
  const entries = evaluateQueue({
    tickets: snapshot.tickets,
    openPullRequests: snapshot.openPullRequests,
    closedPullRequests: snapshot.closedPullRequests ?? [],
    ignoredClosedPrs: snapshot.ignoredClosedPrs ?? {},
    activeRun,
    localNotes: snapshot.localNotes,
  });

  const formatted = formatFactoryStatus({ entries, activeRun, liveStatus });
  return { entries, activeRun, liveStatus, formatted };
}
