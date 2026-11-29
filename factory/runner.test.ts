import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import {
  PR_BODY_RELATIVE_PATH,
  parseGitHubRepoSlug,
  parseOpenPullRequestsJson,
  resolveOptionalFactoryGitHubToken,
  resolvePullRequestBody,
} from "./github.ts";
import type { OpenPullRequest } from "./github.ts";
import { parseTicket } from "./tickets.ts";
import type { Ticket } from "./tickets.ts";
import {
  acquireLock,
  buildAgyArgs,
  parseAgyStreamResult,
  readActiveLock,
  readLocalTicketNotes,
  releaseLock,
  resolveActiveRunInfo,
  runSerialQueueLoop,
  sanitizeAgentEnv,
} from "./runner.ts";
import type { FactoryConfig } from "./runner.ts";

const SAMPLE_CONFIG: FactoryConfig = {
  models: {
    implement: "gemini-pro-orchestrator-neon",
    fixReviewThreads: "gemini-4-hydrogen-high",
    fallback: "gemini-4-neon-high",
  },
  timeLimitMinutes: 30,
  branchPrefix: "factory/",
  checkCommand: "npm run check",
  sandbox: {
    mode: "accept-edits",
    enableTerminalSandbox: true,
    toolPermission: "proceed-in-sandbox",
    extraAllowedPermissions: [],
  },
};

describe("acquireLock / releaseLock", () => {
  it("acquires a lockfile, rejects a live concurrent PID, and cleans a stale dead PID", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "factory-lock-"));
    const lockPath = path.join(tmpDir, ".state", "lock.json");

    try {
      await acquireLock(lockPath, "run-1", () => true);

      await assert.rejects(
        () => acquireLock(lockPath, "run-2", () => true),
        /already running/i
      );

      // Simulate a stale lock belonging to a dead PID.
      await fs.writeFile(
        lockPath,
        JSON.stringify({
          pid: 999999,
          runId: "stale-run",
          startedAt: "2026-01-01T00:00:00.000Z",
        }),
        "utf8"
      );

      await acquireLock(lockPath, "run-3", () => false);
      const raw = JSON.parse(await fs.readFile(lockPath, "utf8")) as {
        runId: string;
        pid: number;
      };
      assert.equal(raw.runId, "run-3");
      assert.equal(raw.pid, process.pid);

      // Releasing with a different runId does not delete the active lock.
      await releaseLock(lockPath, "run-1");
      await fs.access(lockPath);

      // Releasing with the owning runId removes the lock.
      await releaseLock(lockPath, "run-3");
      await assert.rejects(() => fs.access(lockPath));
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });
});

describe("sanitizeAgentEnv", () => {
  it("strips GitHub tokens and other secrets while setting FACTORY_RUN_ID", () => {
    const cleaned = sanitizeAgentEnv(
      {
        PATH: "/usr/bin:/bin",
        HOME: "/Users/example",
        GITHUB_TOKEN: "ghp_secret",
        GH_TOKEN: "ghp_secret_2",
        FACTORY_GITHUB_TOKEN: "github_pat_secret",
        NPM_TOKEN: "npm_secret",
        AWS_SECRET_ACCESS_KEY: "aws_secret",
        OPENAI_API_KEY: "sk_secret",
      },
      "run-42"
    );

    assert.equal(cleaned.PATH, "/usr/bin:/bin");
    assert.equal(cleaned.HOME, "/Users/example");
    assert.equal(cleaned.FACTORY_RUN_ID, "run-42");
    assert.equal(cleaned.GITHUB_TOKEN, undefined);
    assert.equal(cleaned.GH_TOKEN, undefined);
    assert.equal(cleaned.FACTORY_GITHUB_TOKEN, undefined);
    assert.equal(cleaned.NPM_TOKEN, undefined);
    assert.equal(cleaned.AWS_SECRET_ACCESS_KEY, undefined);
    assert.equal(cleaned.OPENAI_API_KEY, undefined);
  });
});

describe("buildAgyArgs", () => {
  it("constructs sandboxed headless agy args with resolved worktree realpath and no glob suffix", () => {
    const args = buildAgyArgs({
      prompt: "Implement ticket",
      worktreeRealpath: "/private/tmp/worktree-03",
      config: SAMPLE_CONFIG,
    });

    assert.equal(args.includes("--dangerously-skip-permissions"), false);
    assert.equal(args.includes("--sandbox"), true);
    assert.equal(
      args[args.indexOf("--model") + 1],
      "gemini-pro-orchestrator-neon"
    );
    assert.equal(args[args.indexOf("--mode") + 1], "accept-edits");
    assert.equal(args[args.indexOf("--output-format") + 1], "stream-json");
    assert.equal(args[args.indexOf("--print-timeout") + 1], "30m");

    const settingsRaw = args[args.indexOf("--settings") + 1];
    const settings = JSON.parse(settingsRaw) as {
      enableTerminalSandbox: boolean;
      toolPermission: string;
      trustedWorkspaces: string[];
      permissions: { allow: string[] };
    };
    assert.equal(settings.enableTerminalSandbox, true);
    assert.equal(settings.toolPermission, "proceed-in-sandbox");
    assert.deepEqual(settings.trustedWorkspaces, ["/private/tmp/worktree-03"]);
    assert.deepEqual(settings.permissions.allow, [
      "write_file(/private/tmp/worktree-03)",
    ]);
  });
});

describe("parseAgyStreamResult", () => {
  it("extracts status and denied_actions from stream-json NDJSON output", () => {
    const ndjson = [
      JSON.stringify({ event: "init", conversation_id: "conv-1" }),
      JSON.stringify({
        event: "result",
        result: {
          conversation_id: "conv-1",
          status: "SUCCESS",
          denied_actions: [{ action: "write_file", display_name: "Edit" }],
          duration_seconds: 12.5,
        },
      }),
    ].join("\n");

    const parsed = parseAgyStreamResult(ndjson);
    assert.equal(parsed.status, "SUCCESS");
    assert.equal(parsed.conversationId, "conv-1");
    assert.equal(parsed.deniedActions.length, 1);
    assert.equal(parsed.deniedActions[0].action, "write_file");
    assert.equal(parsed.deniedActions[0].displayName, "Edit");
  });
});

describe("parseGitHubRepoSlug", () => {
  it("parses HTTPS and SSH GitHub remote URLs", () => {
    assert.deepEqual(
      parseGitHubRepoSlug("https://github.com/graf-semmel/no-more-css.git"),
      { owner: "graf-semmel", repo: "no-more-css" }
    );
    assert.deepEqual(
      parseGitHubRepoSlug("git@github.com:graf-semmel/no-more-css.git"),
      { owner: "graf-semmel", repo: "no-more-css" }
    );
    assert.throws(() => parseGitHubRepoSlug("https://gitlab.com/foo/bar.git"));
  });
});

describe("resolvePullRequestBody", () => {
  const sampleTicket: Ticket = {
    id: "software-factory-v0/03-tracer-bullet",
    spec: "software-factory-v0",
    number: 3,
    filename: "03-tracer-bullet.md",
    path: ".scratch/software-factory-v0/issues/03-tracer-bullet.md",
    branch: "factory/software-factory-v0/03-tracer-bullet",
    title: "03: Tracer bullet",
    status: "ready",
    blockedBy: [],
    specPath: ".scratch/software-factory-v0/spec.md",
  };

  it("uses model-drafted PR body when present and falls back to template when missing", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "factory-pr-body-"));
    try {
      const fallback = await resolvePullRequestBody(tmpDir, sampleTicket);
      assert.match(
        fallback,
        /Implements ticket `software-factory-v0\/03-tracer-bullet`/
      );

      const draftedPath = path.join(tmpDir, PR_BODY_RELATIVE_PATH);
      await fs.mkdir(path.dirname(draftedPath), { recursive: true });
      await fs.writeFile(
        draftedPath,
        "## Summary\n\nModel-written PR body.\n",
        "utf8"
      );

      const drafted = await resolvePullRequestBody(tmpDir, sampleTicket);
      assert.equal(drafted, "## Summary\n\nModel-written PR body.");
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });
});

describe("parseOpenPullRequestsJson", () => {
  it("parses gh pr list JSON into OpenPullRequest entries and rejects invalid payloads", () => {
    const raw = JSON.stringify([
      {
        number: 42,
        headRefName: "factory/software-factory-v0/03-tracer-bullet",
        url: "https://github.com/graf-semmel/no-more-css/pull/42",
        title: "03: Tracer bullet",
      },
    ]);

    assert.deepEqual(parseOpenPullRequestsJson(raw), [
      {
        number: 42,
        headRefName: "factory/software-factory-v0/03-tracer-bullet",
        url: "https://github.com/graf-semmel/no-more-css/pull/42",
        title: "03: Tracer bullet",
      },
    ]);
    assert.deepEqual(parseOpenPullRequestsJson("[]"), []);
    assert.throws(() => parseOpenPullRequestsJson("{}"));
    assert.throws(() =>
      parseOpenPullRequestsJson(JSON.stringify([{ number: "bad" }]))
    );
  });

  it("resolves optional GitHub token from FACTORY_GITHUB_TOKEN, GITHUB_TOKEN, or GH_TOKEN", () => {
    assert.equal(
      resolveOptionalFactoryGitHubToken({
        FACTORY_GITHUB_TOKEN: "pat-1",
        GITHUB_TOKEN: "pat-2",
      }),
      "pat-1"
    );
    assert.equal(
      resolveOptionalFactoryGitHubToken({ GITHUB_TOKEN: "pat-2" }),
      "pat-2"
    );
    assert.equal(
      resolveOptionalFactoryGitHubToken({ GH_TOKEN: "pat-3" }),
      "pat-3"
    );
    assert.equal(resolveOptionalFactoryGitHubToken({}), undefined);
  });
});

describe("readActiveLock / resolveActiveRunInfo / readLocalTicketNotes", () => {
  it("returns active lock only when PID is alive and correlates with live status", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "factory-state-"));
    const lockPath = path.join(tmpDir, "lock.json");
    try {
      assert.equal(await readActiveLock(lockPath, () => true), null);

      await acquireLock(lockPath, "lock-run-1", () => true);
      const aliveLock = await readActiveLock(lockPath, () => true);
      assert.equal(aliveLock?.runId, "lock-run-1");
      assert.equal(await readActiveLock(lockPath, () => false), null);

      const activeFromLive = resolveActiveRunInfo(aliveLock, {
        runId: "ticket-run-1",
        pid: process.pid,
        ticketId: "spec/01-first",
        ticketPath: ".scratch/spec/issues/01-first.md",
        branch: "factory/spec/01-first",
        model: "gemini-pro-orchestrator-neon",
        phase: "running_agent",
        startedAt: "2026-11-30T01:00:00.000Z",
        updatedAt: "2026-11-30T01:00:05.000Z",
        finishedAt: null,
        conversationId: null,
        stdoutLogPath: "factory/.logs/ticket-run-1.jsonl",
        stderrLogPath: "factory/.logs/ticket-run-1.stderr.log",
        activity: null,
        error: null,
        pullRequestUrl: null,
      });
      assert.equal(activeFromLive?.runId, "ticket-run-1");
      assert.equal(activeFromLive?.ticketId, "spec/01-first");

      // Completed live status means no ticket is currently in progress.
      const scanning = resolveActiveRunInfo(aliveLock, {
        runId: "ticket-run-1",
        pid: process.pid,
        ticketId: "spec/01-first",
        ticketPath: ".scratch/spec/issues/01-first.md",
        branch: "factory/spec/01-first",
        model: "gemini-pro-orchestrator-neon",
        phase: "completed",
        startedAt: "2026-11-30T01:00:00.000Z",
        updatedAt: "2026-11-30T01:02:00.000Z",
        finishedAt: "2026-11-30T01:02:00.000Z",
        conversationId: null,
        stdoutLogPath: "factory/.logs/ticket-run-1.jsonl",
        stderrLogPath: "factory/.logs/ticket-run-1.stderr.log",
        activity: null,
        error: null,
        pullRequestUrl: "https://github.com/graf-semmel/no-more-css/pull/1",
      });
      assert.equal(scanning?.ticketId, null);
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });

  it("reads valid local ticket notes from notes.json and ignores malformed entries", async () => {
    const stateDir = await fs.mkdtemp(path.join(os.tmpdir(), "factory-notes-"));
    try {
      assert.deepEqual(await readLocalTicketNotes(stateDir), {});

      await fs.writeFile(
        path.join(stateDir, "notes.json"),
        JSON.stringify({
          "spec/01-blocked": {
            state: "blocked",
            reason: "check failed",
            logPath: "factory/.logs/r1.stderr.log",
          },
          "spec/02-quota": {
            state: "waiting for quota",
          },
          "spec/03-invalid": {
            state: "unknown",
          },
        }),
        "utf8"
      );

      assert.deepEqual(await readLocalTicketNotes(stateDir), {
        "spec/01-blocked": {
          state: "blocked",
          reason: "check failed",
          logPath: "factory/.logs/r1.stderr.log",
        },
        "spec/02-quota": {
          state: "waiting for quota",
        },
      });
    } finally {
      await fs.rm(stateDir, { recursive: true, force: true });
    }
  });
});

describe("runSerialQueueLoop", () => {
  function makeTicket(
    spec: string,
    filename: string,
    status: string,
    blockedBy = "None"
  ): Ticket {
    return parseTicket(
      `.scratch/${spec}/issues/${filename}`,
      `# ${filename}\n\nStatus: ${status}\nBlocked by: ${blockedBy}\n`
    );
  }

  it("executes ready unblocked tickets serially, re-evaluates between runs, and skips dependents of in-review blockers", async () => {
    const tickets = [
      makeTicket("beta", "01-independent-beta.md", "ready"),
      makeTicket("alpha", "02-blocked-by-01.md", "ready", "01"),
      makeTicket("alpha", "01-first.md", "ready"),
      makeTicket("alpha", "03-independent-alpha.md", "ready"),
    ];
    const openPullRequests: OpenPullRequest[] = [];
    const executedIds: string[] = [];
    let prCounter = 10;

    const result = await runSerialQueueLoop({
      loadSnapshot: async () => ({
        tickets,
        openPullRequests: [...openPullRequests],
        localNotes: {},
      }),
      executeTicket: async (ticket) => {
        executedIds.push(ticket.id);
        prCounter += 1;
        const pr = {
          number: prCounter,
          url: `https://github.com/graf-semmel/no-more-css/pull/${prCounter}`,
        };
        openPullRequests.push({
          ...pr,
          headRefName: ticket.branch,
          title: ticket.title,
        });
        return { ticket, pullRequest: pr, runId: `run-${prCounter}` };
      },
    });

    assert.equal(result.status, "completed");
    assert.deepEqual(executedIds, [
      "alpha/01-first",
      "alpha/03-independent-alpha",
      "beta/01-independent-beta",
    ]);
    assert.equal(result.runs.length, 3);
  });

  it("halts immediately without starting subsequent tickets when a run fails", async () => {
    const tickets = [
      makeTicket("alpha", "01-fails.md", "ready"),
      makeTicket("alpha", "02-never-runs.md", "ready"),
    ];
    const executedIds: string[] = [];

    await assert.rejects(
      () =>
        runSerialQueueLoop({
          loadSnapshot: async () => ({
            tickets,
            openPullRequests: [],
            localNotes: {},
          }),
          executeTicket: async (ticket) => {
            executedIds.push(ticket.id);
            throw new Error("check failed");
          },
        }),
      /check failed/
    );

    assert.deepEqual(executedIds, ["alpha/01-fails"]);
  });
});
