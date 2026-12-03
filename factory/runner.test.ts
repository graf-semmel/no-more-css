import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import {
  PR_BODY_RELATIVE_PATH,
  parseClosedPullRequestsJson,
  parseGitHubRepoSlug,
  parseOpenPullRequestsJson,
  resolveOptionalFactoryGitHubToken,
  resolvePullRequestBody,
} from "./github.ts";
import type { OpenPullRequest } from "./github.ts";
import { parseTicket } from "./tickets.ts";
import type { Ticket } from "./tickets.ts";
import {
  RunHaltedError,
  acquireLock,
  buildAgyArgs,
  classifyAgyRunOutcome,
  executeTicketWithDeps,
  isQuotaExhaustedInUsageJson,
  loadConfig,
  parseAgyErrorFromStderr,
  parseAgyStreamResult,
  readActiveLock,
  readLocalTicketNotes,
  releaseLock,
  resolveActiveRunInfo,
  runSerialQueueLoop,
  sanitizeAgentEnv,
  unblockTicketWithDeps,
} from "./runner.ts";
import type { FactoryConfig, TicketExecutionDeps } from "./runner.ts";
import { readFactoryState, saveBlockedTicketNote } from "./state.ts";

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

  it("parses gh pr list --state closed JSON including mergedAt null vs timestamp", () => {
    const raw = JSON.stringify([
      {
        number: 51,
        headRefName: "factory/software-factory-v0/05-brakes",
        url: "https://github.com/graf-semmel/no-more-css/pull/51",
        title: "05: Brakes (closed)",
        mergedAt: null,
      },
      {
        number: 52,
        headRefName: "factory/software-factory-v0/04-queue",
        url: "https://github.com/graf-semmel/no-more-css/pull/52",
        title: "04: Queue (merged)",
        mergedAt: "2026-11-30T11:00:00Z",
      },
    ]);

    assert.deepEqual(parseClosedPullRequestsJson(raw), [
      {
        number: 51,
        headRefName: "factory/software-factory-v0/05-brakes",
        url: "https://github.com/graf-semmel/no-more-css/pull/51",
        title: "05: Brakes (closed)",
        mergedAt: null,
      },
      {
        number: 52,
        headRefName: "factory/software-factory-v0/04-queue",
        url: "https://github.com/graf-semmel/no-more-css/pull/52",
        title: "04: Queue (merged)",
        mergedAt: "2026-11-30T11:00:00Z",
      },
    ]);
    assert.throws(() => parseClosedPullRequestsJson("{}"));
    assert.throws(() =>
      parseClosedPullRequestsJson(
        JSON.stringify([
          {
            number: 1,
            headRefName: "b",
            url: "u",
            title: "t",
            mergedAt: 123,
          },
        ])
      )
    );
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

  it("stops cleanly with waiting_for_quota when a ticket hits quota exhaustion and does not start later tickets", async () => {
    const tickets = [
      makeTicket("alpha", "01-hits-quota.md", "ready"),
      makeTicket("alpha", "02-never-runs.md", "ready"),
    ];
    const executedIds: string[] = [];

    const result = await runSerialQueueLoop({
      loadSnapshot: async () => ({
        tickets,
        openPullRequests: [],
        closedPullRequests: [],
        localNotes: {},
        ignoredClosedPrs: {},
      }),
      executeTicket: async (ticket) => {
        executedIds.push(ticket.id);
        throw new RunHaltedError(
          "waiting for quota",
          "RESOURCE_EXHAUSTED (5h Gemini bucket)",
          "factory/.logs/quota.stderr.log"
        );
      },
    });

    assert.equal(result.status, "waiting_for_quota");
    assert.equal(result.haltedTicket?.id, "alpha/01-hits-quota");
    assert.deepEqual(executedIds, ["alpha/01-hits-quota"]);
  });

  it("skips tickets with unignored closed-unmerged PRs and retries them after unblock", async () => {
    const tickets = [
      makeTicket("alpha", "01-closed.md", "ready"),
      makeTicket("alpha", "02-ready.md", "ready"),
    ];
    const closedPullRequests = [
      {
        number: 77,
        headRefName: "factory/alpha/01-closed",
        url: "https://github.com/graf-semmel/no-more-css/pull/77",
        title: "01-closed",
        mergedAt: null,
      },
    ];
    const openPullRequests: OpenPullRequest[] = [];
    const executedIds: string[] = [];

    const result = await runSerialQueueLoop({
      loadSnapshot: async () => ({
        tickets,
        openPullRequests: [...openPullRequests],
        closedPullRequests,
        localNotes: {},
        ignoredClosedPrs: {},
      }),
      executeTicket: async (ticket) => {
        executedIds.push(ticket.id);
        const pr = {
          number: 80,
          url: "https://github.com/graf-semmel/no-more-css/pull/80",
        };
        openPullRequests.push({
          ...pr,
          headRefName: ticket.branch,
          title: ticket.title,
        });
        return { ticket, pullRequest: pr, runId: "run-80" };
      },
    });

    assert.equal(result.status, "completed");
    assert.deepEqual(executedIds, ["alpha/02-ready"]);
  });
});

describe("quota vs failure classification (Ticket 01 signatures)", () => {
  const emptySummary = {
    status: "ERROR",
    finishedReason: "error",
    error: null,
    deniedActions: [],
    conversationId: null,
    durationSeconds: null,
  };

  it("parses AGY_ERROR JSON lines from stderr", () => {
    const stderr = [
      "some diagnostic line",
      'AGY_ERROR: {"short_error":"Resource exhausted","status":"RESOURCE_EXHAUSTED","code":429,"retryable":false}',
    ].join("\n");

    const parsed = parseAgyErrorFromStderr(stderr);
    assert.equal(parsed?.status, "RESOURCE_EXHAUSTED");
    assert.equal(parsed?.code, 429);
    assert.equal(parsed?.shortError, "Resource exhausted");
  });

  it("classifies exit 3 RESOURCE_EXHAUSTED, 429, credits exhaustion, and /usage probe as quota", () => {
    const resExhausted = classifyAgyRunOutcome({
      exitCode: 3,
      timedOut: false,
      forcedKill: false,
      summary: emptySummary,
      stderrOutput:
        'AGY_ERROR: {"short_error":"Quota exceeded","status":"RESOURCE_EXHAUSTED","code":429}',
    });
    assert.equal(resExhausted.kind, "quota");

    const lowCredits = classifyAgyRunOutcome({
      exitCode: 3,
      timedOut: false,
      forcedKill: false,
      summary: {
        ...emptySummary,
        error: "Your AI credits balance is too low to continue.",
      },
      stderrOutput: "",
    });
    assert.equal(lowCredits.kind, "quota");

    const usageExhausted = classifyAgyRunOutcome({
      exitCode: 3,
      timedOut: false,
      forcedKill: false,
      summary: emptySummary,
      stderrOutput: 'AGY_ERROR: {"short_error":"Turn failed","status":"ERROR"}',
      usageProbe: { exhausted: true, reason: "Gemini Models 5h bucket at 0%" },
    });
    assert.equal(usageExhausted.kind, "quota");
  });

  it("classifies orchestrator timeout, print_timeout, denied actions, and non-quota failures as blocked/timeout", () => {
    const orchestratorTimeout = classifyAgyRunOutcome({
      exitCode: 128,
      timedOut: true,
      forcedKill: true,
      summary: emptySummary,
      stderrOutput: "",
    });
    assert.equal(orchestratorTimeout.kind, "timeout");
    assert.match(orchestratorTimeout.reason, /SIGKILL/);

    const printTimeout = classifyAgyRunOutcome({
      exitCode: 3,
      timedOut: false,
      forcedKill: false,
      summary: { ...emptySummary, finishedReason: "print_timeout" },
      stderrOutput:
        'AGY_ERROR: {"status":"DEADLINE_EXCEEDED","reason":"print_timeout"}',
    });
    assert.equal(printTimeout.kind, "timeout");

    const denied = classifyAgyRunOutcome({
      exitCode: 0,
      timedOut: false,
      forcedKill: false,
      summary: {
        status: "SUCCESS",
        finishedReason: null,
        error: null,
        deniedActions: [{ action: "write_file", displayName: "Edit" }],
        conversationId: "c-1",
        durationSeconds: 3,
      },
      stderrOutput: "",
    });
    assert.equal(denied.kind, "blocked");

    const genericError = classifyAgyRunOutcome({
      exitCode: 3,
      timedOut: false,
      forcedKill: false,
      summary: { ...emptySummary, error: "Internal server error" },
      stderrOutput:
        'AGY_ERROR: {"short_error":"Internal error","status":"INTERNAL"}',
      usageProbe: { exhausted: false, reason: null },
    });
    assert.equal(genericError.kind, "blocked");
  });

  it("detects remaining_fraction <= 0 only for the active model's quota pool in /usage JSON", () => {
    const usageJson = JSON.stringify({
      status: "SUCCESS",
      response: JSON.stringify({
        groups: [
          {
            name: "Gemini Models",
            buckets: {
              "5h": { remaining_fraction: 0 },
              weekly: { remaining_fraction: 0.45 },
            },
          },
          {
            name: "Claude and GPT models",
            buckets: {
              "5h": { remaining_fraction: 0.8 },
              weekly: { remaining_fraction: 0.9 },
            },
          },
        ],
      }),
    });

    assert.equal(
      isQuotaExhaustedInUsageJson(usageJson, "gemini-pro-orchestrator-neon")
        .exhausted,
      true
    );
    assert.equal(
      isQuotaExhaustedInUsageJson(usageJson, "claude-sonnet-5-5-high")
        .exhausted,
      false
    );
    assert.equal(
      isQuotaExhaustedInUsageJson("not-json", "gemini-pro-orchestrator-neon")
        .exhausted,
      false
    );

    // Unlabelled bucket does not falsely match a known model group.
    const unlabelledZero = JSON.stringify({
      groups: [{ title: "Other pool", remaining_fraction: 0 }],
    });
    assert.equal(
      isQuotaExhaustedInUsageJson(
        unlabelledZero,
        "gemini-pro-orchestrator-neon"
      ).exhausted,
      false
    );
  });
});

describe("executeTicketWithDeps — hard brakes and worktree cleanup", () => {
  const sampleTicket = parseTicket(
    ".scratch/software-factory-v0/issues/05-brakes.md",
    "# 05: Brakes\n\nStatus: ready\nBlocked by: None\nSpec: `.scratch/software-factory-v0/spec.md`\n"
  );

  function createBaseDeps(
    overrides: Partial<TicketExecutionDeps> & {
      removedWorktrees: string[];
      prCreated: { count: number };
      branchPushed: { count: number };
    }
  ): TicketExecutionDeps {
    return {
      createWorktree: async (_repoRoot, worktreePath) => {
        await fs.mkdir(worktreePath, { recursive: true });
        return worktreePath;
      },
      removeWorktree: async (_repoRoot, worktreePath) => {
        overrides.removedWorktrees.push(worktreePath);
        await fs.rm(worktreePath, { recursive: true, force: true });
      },
      runAgy: async (_args, options) => {
        await fs.writeFile(
          options.recorder.paths.stdoutLogPath,
          JSON.stringify({
            event: "result",
            result: { status: "SUCCESS", duration_seconds: 1 },
          }) + "\n",
          "utf8"
        );
        await fs.writeFile(options.recorder.paths.stderrLogPath, "", "utf8");
        return {
          exitCode: 0,
          signal: null,
          timedOut: false,
          forcedKill: false,
        };
      },
      probeQuota: async () => ({ exhausted: false, reason: null }),
      runCheck: async () => 0,
      getChangedFiles: async () => [],
      commitAll: async () => true,
      getOriginRemoteUrl: async () =>
        "https://github.com/graf-semmel/no-more-css.git",
      pushBranch: async () => {
        overrides.branchPushed.count += 1;
      },
      createPullRequest: async () => {
        overrides.prCreated.count += 1;
        return {
          number: 99,
          url: "https://github.com/graf-semmel/no-more-css/pull/99",
        };
      },
      ...overrides,
    };
  }

  it("removes worktree, records blocked note with timeout reason/log, and opens no PR on timeout", async () => {
    const tmpDir = await fs.mkdtemp(
      path.join(os.tmpdir(), "factory-brake-timeout-")
    );
    const stateDir = path.join(tmpDir, "factory", ".state");
    const logsDir = path.join(tmpDir, "factory", ".logs");
    const removedWorktrees: string[] = [];
    const prCreated = { count: 0 };
    const branchPushed = { count: 0 };

    try {
      await assert.rejects(
        () =>
          executeTicketWithDeps({
            repoRoot: tmpDir,
            config: SAMPLE_CONFIG,
            githubToken: "tok",
            ticket: sampleTicket,
            stateDir,
            logsDir,
            deps: createBaseDeps({
              removedWorktrees,
              prCreated,
              branchPushed,
              runAgy: async (_args, options) => {
                await fs.writeFile(
                  options.recorder.paths.stdoutLogPath,
                  "",
                  "utf8"
                );
                await fs.writeFile(
                  options.recorder.paths.stderrLogPath,
                  "timed out\n",
                  "utf8"
                );
                return {
                  exitCode: 128,
                  signal: "SIGKILL",
                  timedOut: true,
                  forcedKill: true,
                };
              },
            }),
          }),
        /timed out/i
      );

      assert.equal(removedWorktrees.length, 1);
      assert.equal(branchPushed.count, 0);
      assert.equal(prCreated.count, 0);

      const state = await readFactoryState(stateDir);
      assert.equal(state.notes[sampleTicket.id]?.state, "blocked");
      assert.match(state.notes[sampleTicket.id]?.reason ?? "", /timed out/i);
      assert.ok(state.notes[sampleTicket.id]?.logPath);
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });

  it("removes worktree, records blocked note, and opens no PR when npm run check fails", async () => {
    const tmpDir = await fs.mkdtemp(
      path.join(os.tmpdir(), "factory-brake-check-")
    );
    const stateDir = path.join(tmpDir, "factory", ".state");
    const logsDir = path.join(tmpDir, "factory", ".logs");
    const removedWorktrees: string[] = [];
    const prCreated = { count: 0 };
    const branchPushed = { count: 0 };

    try {
      await assert.rejects(
        () =>
          executeTicketWithDeps({
            repoRoot: tmpDir,
            config: SAMPLE_CONFIG,
            githubToken: "tok",
            ticket: sampleTicket,
            stateDir,
            logsDir,
            deps: createBaseDeps({
              removedWorktrees,
              prCreated,
              branchPushed,
              runCheck: async () => 1,
            }),
          }),
        /Check command failed/
      );

      assert.equal(removedWorktrees.length, 1);
      assert.equal(branchPushed.count, 0);
      assert.equal(prCreated.count, 0);

      const state = await readFactoryState(stateDir);
      assert.equal(state.notes[sampleTicket.id]?.state, "blocked");
      assert.match(
        state.notes[sampleTicket.id]?.reason ?? "",
        /Check command failed/
      );
      assert.match(
        state.notes[sampleTicket.id]?.logPath ?? "",
        /check\.stderr\.log$/
      );
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });

  it("removes worktree, records blocked note, and opens no PR on non-zero non-quota agent exit", async () => {
    const tmpDir = await fs.mkdtemp(
      path.join(os.tmpdir(), "factory-brake-nonzero-")
    );
    const stateDir = path.join(tmpDir, "factory", ".state");
    const logsDir = path.join(tmpDir, "factory", ".logs");
    const removedWorktrees: string[] = [];
    const prCreated = { count: 0 };
    const branchPushed = { count: 0 };

    try {
      await assert.rejects(
        () =>
          executeTicketWithDeps({
            repoRoot: tmpDir,
            config: SAMPLE_CONFIG,
            githubToken: "tok",
            ticket: sampleTicket,
            stateDir,
            logsDir,
            deps: createBaseDeps({
              removedWorktrees,
              prCreated,
              branchPushed,
              runAgy: async (_args, options) => {
                await fs.writeFile(
                  options.recorder.paths.stdoutLogPath,
                  JSON.stringify({
                    event: "result",
                    result: {
                      status: "ERROR",
                      finished_reason: "error",
                      error: "Unknown model",
                    },
                  }) + "\n",
                  "utf8"
                );
                await fs.writeFile(
                  options.recorder.paths.stderrLogPath,
                  'AGY_ERROR: {"status":"INVALID_ARGUMENT","short_error":"Unknown model"}\n',
                  "utf8"
                );
                return {
                  exitCode: 1,
                  signal: null,
                  timedOut: false,
                  forcedKill: false,
                };
              },
            }),
          }),
        /Agent run failed/
      );

      assert.equal(removedWorktrees.length, 1);
      assert.equal(branchPushed.count, 0);
      assert.equal(prCreated.count, 0);

      const state = await readFactoryState(stateDir);
      assert.equal(state.notes[sampleTicket.id]?.state, "blocked");
      assert.match(state.notes[sampleTicket.id]?.reason ?? "", /Unknown model/);
      assert.ok(state.notes[sampleTicket.id]?.logPath);
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });

  it("removes worktree, records waiting for quota, opens no PR, and clears quota note on retry", async () => {
    const tmpDir = await fs.mkdtemp(
      path.join(os.tmpdir(), "factory-brake-quota-")
    );
    const stateDir = path.join(tmpDir, "factory", ".state");
    const logsDir = path.join(tmpDir, "factory", ".logs");
    const removedWorktrees: string[] = [];
    const prCreated = { count: 0 };
    const branchPushed = { count: 0 };

    try {
      let caughtError: unknown = null;
      try {
        await executeTicketWithDeps({
          repoRoot: tmpDir,
          config: SAMPLE_CONFIG,
          githubToken: "tok",
          ticket: sampleTicket,
          stateDir,
          logsDir,
          deps: createBaseDeps({
            removedWorktrees,
            prCreated,
            branchPushed,
            runAgy: async (_args, options) => {
              await fs.writeFile(
                options.recorder.paths.stdoutLogPath,
                JSON.stringify({
                  event: "result",
                  result: { status: "ERROR", finished_reason: "error" },
                }) + "\n",
                "utf8"
              );
              await fs.writeFile(
                options.recorder.paths.stderrLogPath,
                'AGY_ERROR: {"status":"RESOURCE_EXHAUSTED","code":429,"short_error":"5h quota exhausted"}\n',
                "utf8"
              );
              return {
                exitCode: 3,
                signal: null,
                timedOut: false,
                forcedKill: false,
              };
            },
          }),
        });
      } catch (error) {
        caughtError = error;
      }

      assert.ok(caughtError instanceof RunHaltedError);
      assert.equal(caughtError.outcome, "waiting for quota");
      assert.equal(removedWorktrees.length, 1);
      assert.equal(branchPushed.count, 0);
      assert.equal(prCreated.count, 0);

      const stateAfterQuota = await readFactoryState(stateDir);
      assert.equal(
        stateAfterQuota.notes[sampleTicket.id]?.state,
        "waiting for quota"
      );

      // Next retry creates a fresh worktree, succeeds, and leaves no waiting-for-quota note.
      const completed = await executeTicketWithDeps({
        repoRoot: tmpDir,
        config: SAMPLE_CONFIG,
        githubToken: "tok",
        ticket: sampleTicket,
        stateDir,
        logsDir,
        initialState: "waiting for quota",
        deps: createBaseDeps({
          removedWorktrees,
          prCreated,
          branchPushed,
          createWorktree: async (_repoRoot, worktreePath) => {
            await fs.mkdir(
              path.join(worktreePath, path.dirname(sampleTicket.path)),
              { recursive: true }
            );
            await fs.writeFile(
              path.join(worktreePath, sampleTicket.path),
              "# 05: Brakes\n\nStatus: ready\n",
              "utf8"
            );
            return worktreePath;
          },
        }),
      });

      assert.equal(completed.pullRequest.number, 99);
      assert.equal(prCreated.count, 1);
      assert.equal(branchPushed.count, 1);
      const stateAfterRetry = await readFactoryState(stateDir);
      assert.equal(stateAfterRetry.notes[sampleTicket.id], undefined);
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });
});

describe("unblockTicketWithDeps", () => {
  it("clears blocked note, ignores closed-unmerged PRs, and rejects non-unblockable states", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "factory-unblock-"));
    const stateDir = path.join(tmpDir, "factory", ".state");
    const ticket = parseTicket(
      ".scratch/software-factory-v0/issues/05-brakes.md",
      "# 05: Brakes\n\nStatus: ready\nBlocked by: None\n"
    );

    try {
      await saveBlockedTicketNote(stateDir, ticket.id, {
        reason: "PR #12 closed unmerged",
      });

      const result = await unblockTicketWithDeps(stateDir, "05", {
        loadTickets: async () => [ticket],
        listClosedUnmergedPrs: async () => [
          {
            number: 12,
            headRefName: ticket.branch,
            url: "https://github.com/graf-semmel/no-more-css/pull/12",
            title: ticket.title,
            mergedAt: null,
          },
          {
            number: 14,
            headRefName: ticket.branch,
            url: "https://github.com/graf-semmel/no-more-css/pull/14",
            title: ticket.title,
            mergedAt: null,
          },
        ],
      });

      assert.equal(result.ticket.id, ticket.id);
      assert.equal(result.clearedNote, true);
      assert.deepEqual(result.ignoredPrNumbers, [12, 14]);
      assert.equal(result.resultingState, "ready");

      const state = await readFactoryState(stateDir);
      assert.equal(state.notes[ticket.id], undefined);
      assert.deepEqual(state.ignoredClosedPrs[ticket.id], [12, 14]);

      // Rejects done, draft, in review, and in progress tickets.
      const doneTicket = parseTicket(
        ".scratch/software-factory-v0/issues/01-done.md",
        "# 01: Done\n\nStatus: done\nBlocked by: None\n"
      );
      await assert.rejects(
        () =>
          unblockTicketWithDeps(stateDir, "01", {
            loadTickets: async () => [doneTicket],
            listClosedUnmergedPrs: async () => [],
          }),
        /Invalid ticket state transition/
      );

      const draftTicket = parseTicket(
        ".scratch/software-factory-v0/issues/02-draft.md",
        "# 02: Draft\n\nStatus: draft\nBlocked by: None\n"
      );
      await assert.rejects(
        () =>
          unblockTicketWithDeps(stateDir, "02", {
            loadTickets: async () => [draftTicket],
            listClosedUnmergedPrs: async () => [],
          }),
        /in draft/
      );

      await assert.rejects(
        () =>
          unblockTicketWithDeps(stateDir, "05", {
            loadTickets: async () => [ticket],
            listOpenPrs: async () => [
              {
                number: 99,
                headRefName: ticket.branch,
                url: "https://github.com/graf-semmel/no-more-css/pull/99",
                title: ticket.title,
              },
            ],
            listClosedUnmergedPrs: async () => [],
          }),
        /Invalid ticket state transition/
      );

      await assert.rejects(
        () =>
          unblockTicketWithDeps(stateDir, "05", {
            loadTickets: async () => [ticket],
            listClosedUnmergedPrs: async () => [],
            getActiveRun: async () => ({
              runId: "run-active",
              pid: 1234,
              ticketId: ticket.id,
              startedAt: "2026-12-01T10:00:00.000Z",
            }),
          }),
        /Invalid ticket state transition/
      );

      // Ticket with unresolved blocker reports resultingState="blocked" accurately.
      const dependentTicket = parseTicket(
        ".scratch/software-factory-v0/issues/06-dependent.md",
        "# 06: Dependent\n\nStatus: ready\nBlocked by: 05\n"
      );
      await saveBlockedTicketNote(stateDir, dependentTicket.id, {
        reason: "old local block",
      });
      const stillBlocked = await unblockTicketWithDeps(stateDir, "06", {
        loadTickets: async () => [ticket, dependentTicket],
        listClosedUnmergedPrs: async () => [],
      });
      assert.equal(stillBlocked.resultingState, "blocked");
      assert.match(stillBlocked.resultingReason ?? "", /Waiting on/);
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });
});

describe("loadConfig", () => {
  it("loads repo factory/config.json with expected githubTokenKeychain settings", async () => {
    const repoRoot = path.resolve(import.meta.dirname, "..");
    const config = await loadConfig(repoRoot);
    assert.deepEqual(config.githubTokenKeychain, {
      service: "no-more-css-factory-github-token",
      account: "factory",
    });
  });

  it("supports optional githubTokenKeychain, trims valid values, and rejects invalid entries", async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "factory-config-"));
    async function writeTmpConfig(payload: unknown): Promise<void> {
      await fs.mkdir(path.join(tmpDir, "factory"), { recursive: true });
      await fs.writeFile(
        path.join(tmpDir, "factory", "config.json"),
        JSON.stringify(payload, null, 2),
        "utf8"
      );
    }

    try {
      await writeTmpConfig(SAMPLE_CONFIG);
      const withoutKeychain = await loadConfig(tmpDir);
      assert.equal(withoutKeychain.githubTokenKeychain, undefined);

      await writeTmpConfig({
        ...SAMPLE_CONFIG,
        githubTokenKeychain: {
          service: "  custom-service  ",
          account: "  custom-account  ",
        },
      });
      const withKeychain = await loadConfig(tmpDir);
      assert.deepEqual(withKeychain.githubTokenKeychain, {
        service: "custom-service",
        account: "custom-account",
      });

      for (const invalidKeychain of [
        null,
        [],
        "not-an-object",
        { account: "factory" },
        { service: "   ", account: "factory" },
        { service: "no-more-css-factory-github-token" },
        { service: "no-more-css-factory-github-token", account: "" },
      ]) {
        await writeTmpConfig({
          ...SAMPLE_CONFIG,
          githubTokenKeychain: invalidKeychain,
        });
        await assert.rejects(
          () => loadConfig(tmpDir),
          /Invalid factory config/
        );
      }
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });
});
