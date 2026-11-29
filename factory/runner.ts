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
  createPullRequest,
  parseGitHubRepoSlug,
  resolveFactoryGitHubToken,
  resolvePullRequestBody,
} from "./github.ts";
import type { PullRequestResult } from "./github.ts";
import {
  findDisallowedTicketChanges,
  parseTicket,
  selectFirstReadyTicket,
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
        existing = JSON.parse(
          await fs.readFile(lockPath, "utf8")
        ) as Partial<LockRecord>;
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

async function runProcessToLogs(
  command: string,
  args: readonly string[],
  options: {
    cwd: string;
    env: NodeJS.ProcessEnv;
    shell?: boolean;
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
      const child = spawn(command, [...args], {
        cwd: options.cwd,
        env: options.env,
        shell: options.shell ?? false,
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
    const tickets = await Promise.all(
      ticketPaths.map(async (ticketPath) =>
        parseTicket(
          ticketPath,
          await readFileFromOriginMain(repoRoot, ticketPath),
          config.branchPrefix
        )
      )
    );

    const ticket = selectFirstReadyTicket(tickets);
    if (!ticket) {
      console.log("No ready unblocked tickets found on origin/main.");
      return { status: "idle", runId };
    }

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
    const stdoutLogPath = path.join(logsDir, `${runId}.jsonl`);
    const stderrLogPath = path.join(logsDir, `${runId}.stderr.log`);

    console.log(
      `Running headless agy (${config.models.implement}) in ${worktreeRealpath}...`
    );
    const agyExitCode = await runProcessToLogs("agy", agyArgs, {
      cwd: worktreeRealpath,
      env: agentEnv,
      stdoutLogPath,
      stderrLogPath,
    });

    const summary = parseAgyStreamResult(
      await fs.readFile(stdoutLogPath, "utf8")
    );
    if (agyExitCode !== 0 || summary.status !== "SUCCESS") {
      throw new Error(
        `Agent run failed (exitCode=${agyExitCode}, status=${summary.status}, reason=${summary.finishedReason ?? "unknown"}). Logs: ${stdoutLogPath}, ${stderrLogPath}`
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
    const checkStderrLogPath = path.join(logsDir, `${runId}.check.stderr.log`);
    const checkExitCode = await runProcessToLogs(config.checkCommand, [], {
      cwd: worktreeRealpath,
      env: agentEnv,
      shell: true,
      stdoutLogPath: path.join(logsDir, `${runId}.check.stdout.log`),
      stderrLogPath: checkStderrLogPath,
    });
    if (checkExitCode !== 0) {
      throw new Error(
        `Check command failed with exit code ${checkExitCode}. See ${checkStderrLogPath}`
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

    const targetTicketFullPath = path.join(worktreeRealpath, ticket.path);
    const updatedTicket = setTicketStatusDone(
      await fs.readFile(targetTicketFullPath, "utf8")
    );
    await fs.writeFile(targetTicketFullPath, updatedTicket, "utf8");

    await commitAllIfNeeded(
      worktreeRealpath,
      `feat(${ticket.spec}): ${ticket.title}`
    );

    const { owner, repo } = parseGitHubRepoSlug(
      await getOriginRemoteUrl(repoRoot)
    );
    await pushBranch(
      worktreeRealpath,
      ticket.branch,
      `https://github.com/${owner}/${repo}.git`,
      githubToken
    );

    const prBodyPath = path.join(logsDir, `${runId}.pr-body.md`);
    await fs.writeFile(
      prBodyPath,
      await resolvePullRequestBody(worktreeRealpath, ticket),
      "utf8"
    );

    const pullRequest = await createPullRequest({
      cwd: worktreeRealpath,
      head: ticket.branch,
      base: "main",
      title: ticket.title,
      bodyFilePath: prBodyPath,
      token: githubToken,
    });

    console.log(`Opened PR #${pullRequest.number}: ${pullRequest.url}`);
    return { status: "pr_opened", ticket, pullRequest, runId };
  } finally {
    await releaseLock(lockPath, runId);
  }
}
