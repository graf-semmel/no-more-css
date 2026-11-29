import { spawn } from "node:child_process";
import crypto from "node:crypto";
import { createWriteStream } from "node:fs";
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
  buildPullRequestBody,
  createPullRequest,
  parseGitHubRepoSlug,
  resolveFactoryGitHubToken,
} from "./github.ts";
import type { PullRequestResult } from "./github.ts";
import {
  findDisallowedTicketChanges,
  parseTicket,
  selectFirstReadyTicket,
  setTicketStatusDone,
} from "./tickets.ts";
import type { Ticket } from "./tickets.ts";

export interface FactoryModelsConfig {
  implement: string;
  fixReviewThreads: string;
  fallback: string;
}

export interface FactorySandboxConfig {
  mode: string;
  enableTerminalSandbox: boolean;
  toolPermission: string;
  extraAllowedPermissions: string[];
}

export interface FactoryConfig {
  models: FactoryModelsConfig;
  timeLimitMinutes: number;
  branchPrefix: string;
  checkCommand: string;
  sandbox: FactorySandboxConfig;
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

export interface RunSingleTicketResult {
  status: "idle" | "pr_opened";
  ticket?: Ticket;
  pullRequest?: PullRequestResult;
  runId: string;
}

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
    const code = (error as NodeJS.ErrnoException).code;
    return code === "EPERM";
  }
}

export async function loadConfig(repoRoot: string): Promise<FactoryConfig> {
  const configPath = path.join(repoRoot, "factory", "config.json");
  const raw = await fs.readFile(configPath, "utf8");
  const parsed = JSON.parse(raw) as Partial<FactoryConfig>;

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

      let existing: Partial<LockRecord> | null = null;
      try {
        const raw = await fs.readFile(lockPath, "utf8");
        existing = JSON.parse(raw) as Partial<LockRecord>;
      } catch {
        existing = null;
      }

      if (
        existing &&
        typeof existing.pid === "number" &&
        isProcessAlive(existing.pid)
      ) {
        throw new Error(
          `Another factory run is already running (PID ${existing.pid}, runId ${existing.runId ?? "unknown"}).`
        );
      }

      // Stale lockfile from a dead process or corrupt file — clean it up and retry.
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
    const raw = await fs.readFile(lockPath, "utf8");
    const parsed = JSON.parse(raw) as Partial<LockRecord>;
    if (parsed.runId !== runId) {
      return;
    }
    await fs.rm(lockPath, { force: true });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      throw error;
    }
  }
}

export function sanitizeAgentEnv(
  baseEnv: NodeJS.ProcessEnv,
  runId: string
): NodeJS.ProcessEnv {
  const sanitized: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(baseEnv)) {
    if (value === undefined) {
      continue;
    }
    if (EXPLICIT_STRIPPED_ENV_KEYS.has(key.toUpperCase())) {
      continue;
    }
    if (SECRET_ENV_NAME_PATTERN.test(key)) {
      continue;
    }
    sanitized[key] = value;
  }
  sanitized.FACTORY_RUN_ID = runId;
  return sanitized;
}

export function buildAgyArgs(options: BuildAgyArgsOptions): string[] {
  const { prompt, worktreeRealpath, config } = options;
  const allowRules = [
    `write_file(${worktreeRealpath})`,
    ...config.sandbox.extraAllowedPermissions,
  ];
  const settings = {
    enableTerminalSandbox: config.sandbox.enableTerminalSandbox,
    toolPermission: config.sandbox.toolPermission,
    trustedWorkspaces: [worktreeRealpath],
    permissions: {
      allow: allowRules,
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

interface RawDeniedAction {
  action: string;
  display_name?: string;
}

interface RawAgyResultPayload {
  status?: string;
  finished_reason?: string;
  error?: string;
  denied_actions?: RawDeniedAction[];
  conversation_id?: string;
  duration_seconds?: number;
}

interface RawAgyStreamEvent extends RawAgyResultPayload {
  event?: string;
  result?: RawAgyResultPayload;
}

export function parseAgyStreamResult(ndjsonOutput: string): AgyResultSummary {
  let resultPayload: RawAgyResultPayload | null = null;
  const lines = ndjsonOutput.split(/\r?\n/);

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed.startsWith("{")) {
      continue;
    }
    try {
      const parsed = JSON.parse(trimmed) as RawAgyStreamEvent;
      if (parsed.event === "result" && parsed.result) {
        resultPayload = parsed.result;
      } else if (!parsed.event && typeof parsed.status === "string") {
        resultPayload = parsed;
      }
    } catch {
      // Ignore non-JSON diagnostic lines.
    }
  }

  return {
    status: resultPayload?.status ?? "UNKNOWN",
    finishedReason: resultPayload?.finished_reason ?? null,
    error: resultPayload?.error ?? null,
    deniedActions: Array.isArray(resultPayload?.denied_actions)
      ? resultPayload.denied_actions.map((item) => ({
          action: item.action,
          displayName: item.display_name ?? null,
        }))
      : [],
    conversationId: resultPayload?.conversation_id ?? null,
    durationSeconds:
      typeof resultPayload?.duration_seconds === "number"
        ? resultPayload.duration_seconds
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
    "Do NOT modify any other ticket files under `.scratch/*/issues/`.",
    "Do NOT push branches or open pull requests; the orchestrator handles Status: done, push, and PR creation after you exit.",
  ].join("\n");
}

interface ProcessExecutionResult {
  exitCode: number;
  stdout: string;
  stderr: string;
}

async function runProcess(
  command: string,
  args: readonly string[],
  options: {
    cwd: string;
    env: NodeJS.ProcessEnv;
    shell?: boolean;
    stdoutLogPath?: string;
    stderrLogPath?: string;
  }
): Promise<ProcessExecutionResult> {
  return new Promise((resolve, reject) => {
    const stdoutStream = options.stdoutLogPath
      ? createWriteStream(options.stdoutLogPath, { encoding: "utf8" })
      : null;
    const stderrStream = options.stderrLogPath
      ? createWriteStream(options.stderrLogPath, { encoding: "utf8" })
      : null;

    const child = spawn(command, [...args], {
      cwd: options.cwd,
      env: options.env,
      shell: options.shell ?? false,
      stdio: ["ignore", "pipe", "pipe"],
    });

    const stdoutChunks: string[] = [];
    const stderrChunks: string[] = [];

    child.stdout.on("data", (chunk: Buffer) => {
      const text = chunk.toString("utf8");
      stdoutChunks.push(text);
      stdoutStream?.write(text);
    });

    child.stderr.on("data", (chunk: Buffer) => {
      const text = chunk.toString("utf8");
      stderrChunks.push(text);
      stderrStream?.write(text);
    });

    function closeStreams(): Promise<void[]> {
      const closures: Promise<void>[] = [];
      for (const stream of [stdoutStream, stderrStream]) {
        if (stream) {
          closures.push(
            new Promise((done) => {
              stream.end(() => done());
            })
          );
        }
      }
      return Promise.all(closures);
    }

    child.on("error", (error) => {
      closeStreams().finally(() => reject(error));
    });

    child.on("close", (code) => {
      closeStreams().then(
        () =>
          resolve({
            exitCode: code ?? 1,
            stdout: stdoutChunks.join(""),
            stderr: stderrChunks.join(""),
          }),
        (streamError) => reject(streamError)
      );
    });
  });
}

function createRunId(): string {
  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  const suffix = crypto.randomBytes(3).toString("hex");
  return `${timestamp}-${suffix}`;
}

export async function runSingleTicket(
  repoRoot: string
): Promise<RunSingleTicketResult> {
  const config = await loadConfig(repoRoot);
  const runId = createRunId();
  const lockPath = path.join(repoRoot, "factory", ".state", "lock.json");
  const logsDir = path.join(repoRoot, "factory", ".logs");

  await acquireLock(lockPath, runId);

  try {
    const githubToken = resolveFactoryGitHubToken(process.env);
    await fs.mkdir(logsDir, { recursive: true });

    await fetchOriginMain(repoRoot, githubToken);

    const ticketPaths = await listOriginMainTicketPaths(repoRoot);
    const tickets: Ticket[] = [];
    for (const ticketPath of ticketPaths) {
      const content = await readFileFromOriginMain(repoRoot, ticketPath);
      tickets.push(parseTicket(ticketPath, content, config.branchPrefix));
    }

    const ticket = selectFirstReadyTicket(tickets);
    if (!ticket) {
      console.log("No ready unblocked tickets found on origin/main.");
      return { status: "idle", runId };
    }

    console.log(`Selected ticket ${ticket.id} (${ticket.path})`);

    const safeWorktreeName = ticket.id.replace(/[^a-z0-9._-]+/gi, "-");
    const worktreePath = path.join(
      repoRoot,
      "factory",
      ".worktrees",
      safeWorktreeName
    );
    const worktreeRealpath = await createFreshWorktree(
      repoRoot,
      worktreePath,
      ticket.branch
    );

    const prompt = buildImplementPrompt(ticket, config.checkCommand);
    const agyArgs = buildAgyArgs({ prompt, worktreeRealpath, config });
    const agentEnv = sanitizeAgentEnv(process.env, runId);
    const stdoutLogPath = path.join(logsDir, `${runId}.jsonl`);
    const stderrLogPath = path.join(logsDir, `${runId}.stderr.log`);

    console.log(
      `Running headless agy (${config.models.implement}) in ${worktreeRealpath}...`
    );
    const agyRun = await runProcess("agy", agyArgs, {
      cwd: worktreeRealpath,
      env: agentEnv,
      stdoutLogPath,
      stderrLogPath,
    });

    const summary = parseAgyStreamResult(agyRun.stdout);
    if (agyRun.exitCode !== 0 || summary.status !== "SUCCESS") {
      throw new Error(
        `Agent run failed (exitCode=${agyRun.exitCode}, status=${summary.status}, reason=${summary.finishedReason ?? "unknown"}). Logs: ${stdoutLogPath}, ${stderrLogPath}`
      );
    }
    if (summary.deniedActions.length > 0) {
      const deniedList = summary.deniedActions
        .map((item) => item.action)
        .join(", ");
      throw new Error(
        `Agent run had denied actions (${deniedList}). Logs: ${stdoutLogPath}, ${stderrLogPath}`
      );
    }

    console.log(`Running check brake: ${config.checkCommand}`);
    const checkStdoutLogPath = path.join(logsDir, `${runId}.check.stdout.log`);
    const checkStderrLogPath = path.join(logsDir, `${runId}.check.stderr.log`);
    const checkRun = await runProcess(config.checkCommand, [], {
      cwd: worktreeRealpath,
      env: agentEnv,
      shell: true,
      stdoutLogPath: checkStdoutLogPath,
      stderrLogPath: checkStderrLogPath,
    });
    if (checkRun.exitCode !== 0) {
      throw new Error(
        `Check command failed with exit code ${checkRun.exitCode}. See ${checkStderrLogPath}`
      );
    }

    const changedFiles = await getChangedFiles(worktreeRealpath);
    const disallowedTickets = findDisallowedTicketChanges(
      changedFiles,
      ticket.path
    );
    if (disallowedTickets.length > 0) {
      throw new Error(
        `Agent modified disallowed ticket file(s): ${disallowedTickets.join(", ")}`
      );
    }

    const targetTicketFullPath = path.join(worktreeRealpath, ticket.path);
    const currentTicketContent = await fs.readFile(
      targetTicketFullPath,
      "utf8"
    );
    const updatedTicketContent = setTicketStatusDone(currentTicketContent);
    await fs.writeFile(targetTicketFullPath, updatedTicketContent, "utf8");

    await commitAllIfNeeded(
      worktreeRealpath,
      `feat(${ticket.spec}): ${ticket.title}`
    );

    const remoteUrl = await getOriginRemoteUrl(repoRoot);
    const { owner, repo } = parseGitHubRepoSlug(remoteUrl);
    const httpsRemoteUrl = `https://github.com/${owner}/${repo}.git`;
    await pushBranch(
      worktreeRealpath,
      ticket.branch,
      httpsRemoteUrl,
      githubToken
    );

    const pullRequest = await createPullRequest({
      owner,
      repo,
      head: ticket.branch,
      base: "main",
      title: ticket.title,
      body: buildPullRequestBody(ticket),
      token: githubToken,
    });

    console.log(`Opened PR #${pullRequest.number}: ${pullRequest.url}`);
    return { status: "pr_opened", ticket, pullRequest, runId };
  } finally {
    await releaseLock(lockPath, runId);
  }
}
