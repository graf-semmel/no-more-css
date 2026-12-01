import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import {
  LIVE_STATUS_FILENAME,
  createLiveRunRecorder,
  parseAgyStreamEvent,
  readLiveRunStatus,
  runAgyWithLiveLogs,
} from "./observability.ts";
import type { Ticket } from "./tickets.ts";

const SAMPLE_TICKET: Ticket = {
  id: "software-factory-v0/04-serial-queue-status-observability",
  spec: "software-factory-v0",
  number: 4,
  filename: "04-serial-queue-status-observability.md",
  path: ".scratch/software-factory-v0/issues/04-serial-queue-status-observability.md",
  branch: "factory/software-factory-v0/04-serial-queue-status-observability",
  title: "04: Serial queue, blocker gating, and factory status",
  status: "ready",
  blockedBy: [],
  specPath: ".scratch/software-factory-v0/spec.md",
};

describe("parseAgyStreamEvent", () => {
  it("extracts live activity from init, step_update (tool and agent_response), and result events", () => {
    const initEvent = parseAgyStreamEvent(
      JSON.stringify({
        event: "init",
        conversation_id: "conv-123",
        init: { model: "gemini-pro-orchestrator-neon" },
      }),
      "2026-11-30T01:00:00.000Z"
    );
    assert.deepEqual(initEvent, {
      conversationId: "conv-123",
      activity: {
        stepIndex: null,
        stepType: "init",
        state: "DONE",
        toolName: null,
        summary: "Initialized agent (gemini-pro-orchestrator-neon)",
        updatedAt: "2026-11-30T01:00:00.000Z",
      },
    });

    const toolEvent = parseAgyStreamEvent(
      JSON.stringify({
        event: "step_update",
        step_update: {
          conversation_id: "conv-123",
          step_index: 3,
          state: "ACTIVE",
          step_type: "tool",
          tool_name: "read_file",
          tool_info: { Path: "/repo/factory/queue.ts" },
        },
      }),
      "2026-11-30T01:00:05.000Z"
    );
    assert.deepEqual(toolEvent, {
      conversationId: "conv-123",
      activity: {
        stepIndex: 3,
        stepType: "tool",
        state: "ACTIVE",
        toolName: "read_file",
        summary: "Running tool read_file (/repo/factory/queue.ts)",
        updatedAt: "2026-11-30T01:00:05.000Z",
      },
    });

    const responseEvent = parseAgyStreamEvent(
      JSON.stringify({
        event: "step_update",
        step_update: {
          conversation_id: "conv-123",
          step_index: 4,
          state: "ACTIVE",
          step_type: "agent_response",
          text_delta: "Implementing\nqueue evaluation",
        },
      }),
      "2026-11-30T01:00:08.000Z"
    );
    assert.equal(
      responseEvent?.activity.summary,
      "Responding: Implementing queue evaluation"
    );

    const resultEvent = parseAgyStreamEvent(
      JSON.stringify({
        event: "result",
        result: {
          conversation_id: "conv-123",
          status: "SUCCESS",
          duration_seconds: 18.4,
        },
      }),
      "2026-11-30T01:00:18.000Z"
    );
    assert.equal(
      resultEvent?.activity.summary,
      "Agent finished (SUCCESS, 18.4s)"
    );

    assert.equal(parseAgyStreamEvent("not json at all"), null);
    assert.equal(parseAgyStreamEvent(""), null);
  });
});

describe("createLiveRunRecorder / readLiveRunStatus", () => {
  it("writes timestamped run status and live.json updates through lifecycle phases", async () => {
    const logsDir = await fs.mkdtemp(path.join(os.tmpdir(), "factory-logs-"));
    try {
      assert.equal(await readLiveRunStatus(logsDir), null);

      const recorder = createLiveRunRecorder({
        logsDir,
        runId: "2026-11-30T01-00-00-000Z-abc123",
        ticket: SAMPLE_TICKET,
        model: "gemini-pro-orchestrator-neon",
      });

      await recorder.start();

      const liveAfterStart = await readLiveRunStatus(logsDir);
      assert.equal(liveAfterStart?.runId, "2026-11-30T01-00-00-000Z-abc123");
      assert.equal(liveAfterStart?.ticketId, SAMPLE_TICKET.id);
      assert.equal(liveAfterStart?.phase, "preparing");
      assert.equal(liveAfterStart?.finishedAt, null);

      await recorder.setPhase("running_agent", "Starting headless agy");
      recorder.recordStreamLine(
        JSON.stringify({
          event: "step_update",
          step_update: {
            conversation_id: "conv-99",
            step_index: 2,
            state: "ACTIVE",
            step_type: "tool",
            tool_name: "run_command",
            tool_info: { CommandLine: "npm test" },
          },
        })
      );
      await recorder.flush();

      const liveMidRun = await readLiveRunStatus(logsDir);
      assert.equal(liveMidRun?.phase, "running_agent");
      assert.equal(liveMidRun?.conversationId, "conv-99");
      assert.equal(liveMidRun?.activity?.toolName, "run_command");
      assert.match(
        liveMidRun?.activity?.summary ?? "",
        /run_command.*npm test/
      );

      await recorder.complete(
        "https://github.com/graf-semmel/no-more-css/pull/77"
      );

      const liveDone = await readLiveRunStatus(logsDir);
      assert.equal(liveDone?.phase, "completed");
      assert.equal(
        liveDone?.pullRequestUrl,
        "https://github.com/graf-semmel/no-more-css/pull/77"
      );
      assert.notEqual(liveDone?.finishedAt, null);

      const perRunStatus = JSON.parse(
        await fs.readFile(
          path.join(logsDir, "2026-11-30T01-00-00-000Z-abc123.status.json"),
          "utf8"
        )
      ) as { phase: string; runId: string };
      assert.equal(perRunStatus.phase, "completed");
      assert.equal(perRunStatus.runId, "2026-11-30T01-00-00-000Z-abc123");

      // Failure path records phase=failed, error, and finishedAt.
      const failingRecorder = createLiveRunRecorder({
        logsDir,
        runId: "2026-11-30T01-05-00-000Z-def456",
        ticket: SAMPLE_TICKET,
        model: "gemini-pro-orchestrator-neon",
      });
      await failingRecorder.start();
      await failingRecorder.fail("Check command exited 1");
      const liveFailed = await readLiveRunStatus(logsDir);
      assert.equal(liveFailed?.phase, "failed");
      assert.equal(liveFailed?.error, "Check command exited 1");
      assert.notEqual(liveFailed?.finishedAt, null);

      // Corrupt live.json returns null cleanly rather than crashing factory status.
      await fs.writeFile(
        path.join(logsDir, LIVE_STATUS_FILENAME),
        "{corrupt",
        "utf8"
      );
      assert.equal(await readLiveRunStatus(logsDir), null);
    } finally {
      await fs.rm(logsDir, { recursive: true, force: true });
    }
  });
});

describe("runAgyWithLiveLogs — timeout enforcement", () => {
  it("terminates a timed-out process gracefully with SIGTERM when it handles SIGTERM", async () => {
    const logsDir = await fs.mkdtemp(
      path.join(os.tmpdir(), "factory-timeout-term-")
    );
    try {
      const recorder = createLiveRunRecorder({
        logsDir,
        runId: "run-sigterm",
        ticket: SAMPLE_TICKET,
        model: "gemini-pro-orchestrator-neon",
      });
      await recorder.start();

      const result = await runAgyWithLiveLogs(
        ["-e", "setInterval(() => {}, 1000);"],
        {
          cwd: logsDir,
          env: process.env,
          recorder,
          command: process.execPath,
          timeoutMs: 80,
          killGraceMs: 500,
        }
      );

      assert.equal(result.timedOut, true);
      assert.equal(result.forcedKill, false);
      assert.equal(result.signal, "SIGTERM");
      assert.notEqual(result.exitCode, 0);
    } finally {
      await fs.rm(logsDir, { recursive: true, force: true });
    }
  });

  it("escalates from SIGTERM to SIGKILL after grace period when the process ignores SIGTERM", async () => {
    const logsDir = await fs.mkdtemp(
      path.join(os.tmpdir(), "factory-timeout-kill-")
    );
    try {
      const recorder = createLiveRunRecorder({
        logsDir,
        runId: "run-sigkill",
        ticket: SAMPLE_TICKET,
        model: "gemini-pro-orchestrator-neon",
      });
      await recorder.start();

      const result = await runAgyWithLiveLogs(
        ["-e", 'process.on("SIGTERM", () => {}); setInterval(() => {}, 1000);'],
        {
          cwd: logsDir,
          env: process.env,
          recorder,
          command: process.execPath,
          timeoutMs: 250,
          killGraceMs: 100,
        }
      );

      assert.equal(result.timedOut, true);
      assert.equal(result.forcedKill, true);
      assert.equal(result.signal, "SIGKILL");
      assert.notEqual(result.exitCode, 0);
    } finally {
      await fs.rm(logsDir, { recursive: true, force: true });
    }
  });
});
