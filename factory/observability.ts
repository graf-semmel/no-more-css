import { spawn } from "node:child_process";
import { createWriteStream } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import type { Ticket } from "./tickets.ts";

export const LIVE_STATUS_FILENAME = "live.json";

export type RunPhase =
  | "preparing"
  | "running_agent"
  | "running_check"
  | "publishing_pr"
  | "completed"
  | "failed";

export interface LiveActivity {
  stepIndex: number | null;
  stepType: string | null;
  state: string | null;
  toolName: string | null;
  summary: string;
  updatedAt: string;
}

export interface LiveRunStatus {
  runId: string;
  pid: number;
  ticketId: string;
  ticketPath: string;
  branch: string;
  model: string;
  phase: RunPhase;
  startedAt: string;
  updatedAt: string;
  finishedAt: string | null;
  conversationId: string | null;
  stdoutLogPath: string;
  stderrLogPath: string;
  activity: LiveActivity | null;
  error: string | null;
  pullRequestUrl: string | null;
}

export interface RunLogPaths {
  stdoutLogPath: string;
  stderrLogPath: string;
  checkStdoutLogPath: string;
  checkStderrLogPath: string;
  statusLogPath: string;
  prBodyPath: string;
  liveStatusPath: string;
}

export interface ParsedStreamActivity {
  conversationId: string | null;
  activity: LiveActivity;
}

export interface CreateLiveRunRecorderOptions {
  logsDir: string;
  runId: string;
  ticket: Ticket;
  model: string;
  pid?: number;
}

export interface LiveRunRecorder {
  readonly paths: RunLogPaths;
  start(): Promise<void>;
  setPhase(phase: RunPhase, summary?: string): Promise<void>;
  recordStreamLine(line: string): void;
  complete(pullRequestUrl: string): Promise<void>;
  fail(errorMessage: string): Promise<void>;
  flush(): Promise<void>;
}

export interface RunAgyWithLiveLogsOptions {
  cwd: string;
  env: NodeJS.ProcessEnv;
  recorder: LiveRunRecorder;
}

interface RawInitPayload {
  model?: string;
}

interface RawStepUpdatePayload {
  conversation_id?: string;
  step_index?: number;
  state?: string;
  step_type?: string;
  tool_name?: string;
  text_delta?: string;
  tool_info?: Record<string, unknown>;
}

interface RawResultPayload {
  conversation_id?: string;
  status?: string;
  duration_seconds?: number;
}

interface RawStreamEnvelope {
  event?: string;
  conversation_id?: string;
  init?: RawInitPayload;
  step_update?: RawStepUpdatePayload;
  result?: RawResultPayload;
}

const MAX_SNIPPET_LENGTH = 80;
const TOOL_DETAIL_KEYS = [
  "Path",
  "path",
  "CommandLine",
  "command",
  "Query",
  "query",
  "file",
];

let tempFileCounter = 0;

export function getRunLogPaths(logsDir: string, runId: string): RunLogPaths {
  return {
    stdoutLogPath: path.join(logsDir, `${runId}.jsonl`),
    stderrLogPath: path.join(logsDir, `${runId}.stderr.log`),
    checkStdoutLogPath: path.join(logsDir, `${runId}.check.stdout.log`),
    checkStderrLogPath: path.join(logsDir, `${runId}.check.stderr.log`),
    statusLogPath: path.join(logsDir, `${runId}.status.json`),
    prBodyPath: path.join(logsDir, `${runId}.pr-body.md`),
    liveStatusPath: path.join(logsDir, LIVE_STATUS_FILENAME),
  };
}

function collapseAndTruncate(
  text: string,
  maxLength = MAX_SNIPPET_LENGTH
): string {
  const singleLine = text.replace(/\s+/g, " ").trim();
  if (singleLine.length <= maxLength) {
    return singleLine;
  }
  return `${singleLine.slice(0, maxLength - 1)}…`;
}

function extractToolDetail(
  toolInfo: Record<string, unknown> | undefined
): string | null {
  if (!toolInfo) {
    return null;
  }
  for (const key of TOOL_DETAIL_KEYS) {
    const value = toolInfo[key];
    if (typeof value === "string" && value.trim().length > 0) {
      return collapseAndTruncate(value, 60);
    }
  }
  return null;
}

function summarizeStepUpdate(step: RawStepUpdatePayload): string {
  const stepType = step.step_type ?? "step";
  const state = step.state ?? "ACTIVE";

  if (stepType === "tool" && step.tool_name) {
    const verb = state === "DONE" ? "Finished tool" : "Running tool";
    const detail = extractToolDetail(step.tool_info);
    return detail
      ? `${verb} ${step.tool_name} (${detail})`
      : `${verb} ${step.tool_name}`;
  }

  if (stepType === "agent_response") {
    const snippet =
      typeof step.text_delta === "string"
        ? collapseAndTruncate(step.text_delta)
        : "";
    return snippet ? `Responding: ${snippet}` : "Responding";
  }

  if (stepType === "checkpoint") {
    return "Checkpoint";
  }

  if (stepType === "user_input") {
    return "Received prompt";
  }

  return `${stepType} (${state})`;
}

export function parseAgyStreamEvent(
  line: string,
  now: string = new Date().toISOString()
): ParsedStreamActivity | null {
  const trimmed = line.trim();
  if (!trimmed.startsWith("{")) {
    return null;
  }

  let parsed: RawStreamEnvelope;
  try {
    parsed = JSON.parse(trimmed) as RawStreamEnvelope;
  } catch {
    return null;
  }

  if (parsed.event === "init") {
    const modelLabel = parsed.init?.model ?? "unknown";
    return {
      conversationId: parsed.conversation_id ?? null,
      activity: {
        stepIndex: null,
        stepType: "init",
        state: "DONE",
        toolName: null,
        summary: `Initialized agent (${modelLabel})`,
        updatedAt: now,
      },
    };
  }

  if (parsed.event === "step_update" && parsed.step_update) {
    const step = parsed.step_update;
    return {
      conversationId: step.conversation_id ?? parsed.conversation_id ?? null,
      activity: {
        stepIndex: typeof step.step_index === "number" ? step.step_index : null,
        stepType: step.step_type ?? null,
        state: step.state ?? null,
        toolName: step.tool_name ?? null,
        summary: summarizeStepUpdate(step),
        updatedAt: now,
      },
    };
  }

  if (parsed.event === "result" && parsed.result) {
    const statusLabel = parsed.result.status ?? "UNKNOWN";
    const durationSuffix =
      typeof parsed.result.duration_seconds === "number"
        ? `, ${parsed.result.duration_seconds.toFixed(1)}s`
        : "";
    return {
      conversationId:
        parsed.result.conversation_id ?? parsed.conversation_id ?? null,
      activity: {
        stepIndex: null,
        stepType: "result",
        state: "DONE",
        toolName: null,
        summary: `Agent finished (${statusLabel}${durationSuffix})`,
        updatedAt: now,
      },
    };
  }

  return null;
}

async function writeJsonAtomic(
  targetPath: string,
  data: unknown
): Promise<void> {
  tempFileCounter += 1;
  const tempPath = `${targetPath}.${process.pid}.${tempFileCounter}.tmp`;
  await fs.writeFile(tempPath, JSON.stringify(data, null, 2) + "\n", "utf8");
  await fs.rename(tempPath, targetPath);
}

export function createLiveRunRecorder(
  options: CreateLiveRunRecorderOptions
): LiveRunRecorder {
  const paths = getRunLogPaths(options.logsDir, options.runId);
  const startedAt = new Date().toISOString();

  const status: LiveRunStatus = {
    runId: options.runId,
    pid: options.pid ?? process.pid,
    ticketId: options.ticket.id,
    ticketPath: options.ticket.path,
    branch: options.ticket.branch,
    model: options.model,
    phase: "preparing",
    startedAt,
    updatedAt: startedAt,
    finishedAt: null,
    conversationId: null,
    stdoutLogPath: paths.stdoutLogPath,
    stderrLogPath: paths.stderrLogPath,
    activity: {
      stepIndex: null,
      stepType: "orchestrator",
      state: "ACTIVE",
      toolName: null,
      summary: "Preparing isolated worktree",
      updatedAt: startedAt,
    },
    error: null,
    pullRequestUrl: null,
  };

  let writeInFlight: Promise<void> | null = null;
  let writePending = false;

  async function persistSnapshot(): Promise<void> {
    await fs.mkdir(options.logsDir, { recursive: true });
    const snapshot: LiveRunStatus = {
      ...status,
      activity: status.activity ? { ...status.activity } : null,
    };
    await Promise.all([
      writeJsonAtomic(paths.liveStatusPath, snapshot),
      writeJsonAtomic(paths.statusLogPath, snapshot),
    ]);
  }

  function scheduleFlush(): void {
    if (writeInFlight) {
      writePending = true;
      return;
    }
    writeInFlight = (async () => {
      try {
        do {
          writePending = false;
          await persistSnapshot();
        } while (writePending);
      } finally {
        writeInFlight = null;
      }
    })();
  }

  async function flush(): Promise<void> {
    scheduleFlush();
    while (writeInFlight) {
      await writeInFlight;
    }
  }

  async function start(): Promise<void> {
    await flush();
  }

  async function setPhase(phase: RunPhase, summary?: string): Promise<void> {
    const now = new Date().toISOString();
    status.phase = phase;
    status.updatedAt = now;
    if (summary) {
      status.activity = {
        stepIndex: null,
        stepType: "orchestrator",
        state: "ACTIVE",
        toolName: null,
        summary,
        updatedAt: now,
      };
    }
    await flush();
  }

  function recordStreamLine(line: string): void {
    const parsed = parseAgyStreamEvent(line);
    if (!parsed) {
      return;
    }
    if (parsed.conversationId) {
      status.conversationId = parsed.conversationId;
    }
    status.activity = parsed.activity;
    status.updatedAt = parsed.activity.updatedAt;
    scheduleFlush();
  }

  async function complete(pullRequestUrl: string): Promise<void> {
    const now = new Date().toISOString();
    status.phase = "completed";
    status.pullRequestUrl = pullRequestUrl;
    status.updatedAt = now;
    status.finishedAt = now;
    status.activity = {
      stepIndex: null,
      stepType: "orchestrator",
      state: "DONE",
      toolName: null,
      summary: `Opened PR ${pullRequestUrl}`,
      updatedAt: now,
    };
    await flush();
  }

  async function fail(errorMessage: string): Promise<void> {
    const now = new Date().toISOString();
    status.phase = "failed";
    status.error = errorMessage;
    status.updatedAt = now;
    status.finishedAt = now;
    status.activity = {
      stepIndex: null,
      stepType: "orchestrator",
      state: "DONE",
      toolName: null,
      summary: `Failed: ${collapseAndTruncate(errorMessage, 120)}`,
      updatedAt: now,
    };
    await flush();
  }

  return {
    paths,
    start,
    setPhase,
    recordStreamLine,
    complete,
    fail,
    flush,
  };
}

export async function readLiveRunStatus(
  logsDir: string
): Promise<LiveRunStatus | null> {
  const livePath = path.join(logsDir, LIVE_STATUS_FILENAME);
  try {
    const parsed = JSON.parse(
      await fs.readFile(livePath, "utf8")
    ) as Partial<LiveRunStatus>;
    if (
      typeof parsed.runId !== "string" ||
      typeof parsed.pid !== "number" ||
      typeof parsed.ticketId !== "string" ||
      typeof parsed.phase !== "string"
    ) {
      return null;
    }
    return parsed as LiveRunStatus;
  } catch {
    return null;
  }
}

export async function runAgyWithLiveLogs(
  args: readonly string[],
  options: RunAgyWithLiveLogsOptions
): Promise<number> {
  const { recorder } = options;
  await fs.mkdir(path.dirname(recorder.paths.stdoutLogPath), {
    recursive: true,
  });

  const stderrHandle = await fs.open(recorder.paths.stderrLogPath, "w");
  const stdoutStream = createWriteStream(recorder.paths.stdoutLogPath, {
    encoding: "utf8",
  });

  try {
    const exitCode = await new Promise<number>((resolve, reject) => {
      const child = spawn("agy", [...args], {
        cwd: options.cwd,
        env: options.env,
        stdio: ["ignore", "pipe", stderrHandle.fd],
      });

      let lineBuffer = "";

      if (child.stdout) {
        child.stdout.setEncoding("utf8");
        child.stdout.on("data", (chunk: string) => {
          stdoutStream.write(chunk);
          lineBuffer += chunk;
          let newlineIndex = lineBuffer.indexOf("\n");
          while (newlineIndex >= 0) {
            const line = lineBuffer.slice(0, newlineIndex);
            lineBuffer = lineBuffer.slice(newlineIndex + 1);
            recorder.recordStreamLine(line);
            newlineIndex = lineBuffer.indexOf("\n");
          }
        });
      }

      child.on("error", reject);
      child.on("close", (code) => {
        if (lineBuffer.trim().length > 0) {
          recorder.recordStreamLine(lineBuffer);
        }
        resolve(code ?? 1);
      });
    });

    await new Promise<void>((resolve, reject) => {
      stdoutStream.end((error?: Error | null) => {
        if (error) {
          reject(error);
        } else {
          resolve();
        }
      });
    });

    await recorder.flush();
    return exitCode;
  } finally {
    if (!stdoutStream.closed) {
      stdoutStream.destroy();
    }
    await stderrHandle.close();
  }
}
