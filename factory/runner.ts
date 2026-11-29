import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import {
  commitAllIfNeeded,
  createFreshWorktree,
  fetchOriginMain,
  getChangedFiles,
  getOriginRemoteUrl,
  listOriginMainTicketPaths,
  pushBranch,
  readFileFromOriginMain,
} from "./git.ts";
import {
  PR_BODY_RELATIVE_PATH,
  buildHttpsGitHubUrl,
  createPullRequest,
  listOpenPullRequests,
  resolveFactoryGitHubToken,
  resolveOptionalFactoryGitHubToken,
  resolvePullRequestBody,
} from "./github.ts";
import type { OpenPullRequest, PullRequestResult } from "./github.ts";
import {
  createLiveRunRecorder,
  readLiveRunStatus,
  runAgyWithLiveLogs,
} from "./observability.ts";
import type { LiveRunStatus } from "./observability.ts";
import {
  evaluateQueue,
  formatFactoryStatus,
  selectNextRunnableTicket,
} from "./queue.ts";
import type { ActiveRunInfo, QueueEntry, TicketStateNote } from "./queue.ts";
import {
  findDisallowedTicketChanges,
  parseTicket,
  setTicketStatusDone,
} from "./tickets.ts";
import type { Ticket } from "./tickets.ts";

export interface FactoryConfig {
  models: {
    implement: string;
    fixReviewThreads: string;
    fallback: string;
  };
  timeLimitMinutes: number;
  branchPrefix: string;
  checkCommand: string;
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
  localNotes: Record<string, TicketStateNote>;
}

export interface RunSerialQueueLoopOptions {
  loadSnapshot: () => Promise<QueueSnapshot>;
  executeTicket: (ticket: Ticket) => Promise<CompletedTicketRun>;
}

export interface StartFactoryResult {
  status: "idle" | "completed";
  runs: CompletedTicketRun[];
}

export interface FactoryStatusResult {
  entries: QueueEntry[];
  activeRun: ActiveRunInfo | null;
  liveStatus: LiveRunStatus | null;
  formatted: string;
}

const NOTES_FILENAME = "notes.json";
const LOCK_FILENAME = "lock.json";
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

  return parsed as FactoryConfig;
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

export async function readLocalTicketNotes(
  stateDir: string
): Promise<Record<string, TicketStateNote>> {
  const notesPath = path.join(stateDir, NOTES_FILENAME);
  try {
    const raw: unknown = JSON.parse(await fs.readFile(notesPath, "utf8"));
    if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
      return {};
    }

    const notes: Record<string, TicketStateNote> = {};
    for (const [ticketId, value] of Object.entries(raw)) {
      if (typeof value !== "object" || value === null) {
        continue;
      }
      const candidate = value as Partial<TicketStateNote>;
      if (
        candidate.state !== "blocked" &&
        candidate.state !== "waiting for quota"
      ) {
        continue;
      }
      const note: TicketStateNote = { state: candidate.state };
      if (typeof candidate.reason === "string") {
        note.reason = candidate.reason;
      }
      if (typeof candidate.logPath === "string") {
        note.logPath = candidate.logPath;
      }
      if (typeof candidate.updatedAt === "string") {
        note.updatedAt = candidate.updatedAt;
      }
      notes[ticketId] = note;
    }
    return notes;
  } catch {
    return {};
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
  const [ticketPaths, openPullRequests, localNotes] = await Promise.all([
    listOriginMainTicketPaths(repoRoot),
    listOpenPullRequests({ cwd: repoRoot, token: githubToken }),
    readLocalTicketNotes(stateDir),
  ]);

  const tickets = await Promise.all(
    ticketPaths.map(async (ticketPath) =>
      parseTicket(
        ticketPath,
        await readFileFromOriginMain(repoRoot, ticketPath),
        config.branchPrefix
      )
    )
  );

  return { tickets, openPullRequests, localNotes };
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

    const completedRun = await options.executeTicket(nextEntry.ticket);
    runs.push(completedRun);
    openedLocally.push({
      number: completedRun.pullRequest.number,
      headRefName: completedRun.ticket.branch,
      url: completedRun.pullRequest.url,
      title: completedRun.ticket.title,
    });
  }
}

async function executeTicketRun(
  repoRoot: string,
  config: FactoryConfig,
  githubToken: string,
  ticket: Ticket,
  logsDir: string
): Promise<CompletedTicketRun> {
  const runId = createRunId();
  const recorder = createLiveRunRecorder({
    logsDir,
    runId,
    ticket,
    model: config.models.implement,
  });
  await recorder.start();

  try {
    console.log(`Selected ticket ${ticket.id} (${ticket.path})`);

    const worktreePath = path.join(
      repoRoot,
      "factory",
      ".worktrees",
      ticket.id.replace(/[^a-z0-9._-]+/gi, "-")
    );
    const worktreeRealpath = await createFreshWorktree(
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

    const agyExitCode = await runAgyWithLiveLogs(agyArgs, {
      cwd: worktreeRealpath,
      env: agentEnv,
      recorder,
    });

    const summary = parseAgyStreamResult(
      await fs.readFile(recorder.paths.stdoutLogPath, "utf8")
    );
    if (agyExitCode !== 0 || summary.status !== "SUCCESS") {
      throw new Error(
        `Agent run failed (exitCode=${agyExitCode}, status=${summary.status}, reason=${summary.finishedReason ?? "unknown"}). Logs: ${recorder.paths.stdoutLogPath}, ${recorder.paths.stderrLogPath}`
      );
    }
    if (summary.deniedActions.length > 0) {
      const deniedList = summary.deniedActions
        .map((item) => item.action)
        .join(", ");
      throw new Error(
        `Agent run had denied actions (${deniedList}). Logs: ${recorder.paths.stdoutLogPath}, ${recorder.paths.stderrLogPath}`
      );
    }

    await recorder.setPhase(
      "running_check",
      `Running check brake: ${config.checkCommand}`
    );
    console.log(`Running check brake: ${config.checkCommand}`);
    const checkExitCode = await runCommandToLogs(config.checkCommand, {
      cwd: worktreeRealpath,
      env: agentEnv,
      stdoutLogPath: recorder.paths.checkStdoutLogPath,
      stderrLogPath: recorder.paths.checkStderrLogPath,
    });
    if (checkExitCode !== 0) {
      throw new Error(
        `Check command failed with exit code ${checkExitCode}. See ${recorder.paths.checkStderrLogPath}`
      );
    }

    const disallowedTickets = findDisallowedTicketChanges(
      await getChangedFiles(worktreeRealpath),
      ticket.path
    );
    if (disallowedTickets.length > 0) {
      throw new Error(
        `Agent modified disallowed ticket file(s): ${disallowedTickets.join(", ")}`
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

    await commitAllIfNeeded(
      worktreeRealpath,
      `feat(${ticket.spec}): ${ticket.title}`
    );

    const httpsRemoteUrl = buildHttpsGitHubUrl(
      await getOriginRemoteUrl(repoRoot)
    );
    await pushBranch(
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

    const pullRequest = await createPullRequest({
      cwd: worktreeRealpath,
      head: ticket.branch,
      base: "main",
      title: ticket.title,
      bodyFilePath: recorder.paths.prBodyPath,
      token: githubToken,
    });

    await recorder.complete(pullRequest.url);
    console.log(`Opened PR #${pullRequest.number}: ${pullRequest.url}`);
    return { ticket, pullRequest, runId };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await recorder.fail(message);
    throw error;
  }
}

export async function startFactory(
  repoRoot: string
): Promise<StartFactoryResult> {
  const config = await loadConfig(repoRoot);
  const { stateDir, logsDir, lockPath } = resolveFactoryPaths(repoRoot);
  const lockRunId = createRunId();

  await acquireLock(lockPath, lockRunId);

  try {
    const githubToken = resolveFactoryGitHubToken(process.env);
    await fs.mkdir(logsDir, { recursive: true });

    const result = await runSerialQueueLoop({
      loadSnapshot: () =>
        loadQueueSnapshot(repoRoot, config, stateDir, githubToken),
      executeTicket: (ticket) =>
        executeTicketRun(repoRoot, config, githubToken, ticket, logsDir),
    });

    if (result.status === "idle") {
      console.log("No ready unblocked tickets found on origin/main.");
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
  const githubToken = resolveOptionalFactoryGitHubToken(process.env);

  const [snapshot, activeLock, liveStatus] = await Promise.all([
    loadQueueSnapshot(repoRoot, config, stateDir, githubToken),
    readActiveLock(lockPath),
    readLiveRunStatus(logsDir),
  ]);

  const activeRun = resolveActiveRunInfo(activeLock, liveStatus);
  const entries = evaluateQueue({
    tickets: snapshot.tickets,
    openPullRequests: snapshot.openPullRequests,
    activeRun,
    localNotes: snapshot.localNotes,
  });

  const formatted = formatFactoryStatus({ entries, activeRun, liveStatus });
  return { entries, activeRun, liveStatus, formatted };
}
