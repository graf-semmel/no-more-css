import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  evaluateQueue,
  formatFactoryStatus,
  selectNextRunnableTicket,
} from "./queue.ts";
import { parseTicket } from "./tickets.ts";
import type { Ticket } from "./tickets.ts";

function makeTicket(
  spec: string,
  filename: string,
  status: string,
  blockedBy = "None"
): Ticket {
  const slug = filename.replace(/\.md$/, "");
  return parseTicket(
    `.scratch/${spec}/issues/${filename}`,
    [
      `# ${slug}`,
      "",
      `Status: ${status}`,
      `Blocked by: ${blockedBy}`,
      `Spec: \`.scratch/${spec}/spec.md\``,
    ].join("\n")
  );
}

describe("evaluateQueue — deterministic ordering", () => {
  it("orders tickets deterministically by spec name and numeric <NN> prefix", () => {
    const tickets = [
      makeTicket("beta", "01-first-beta.md", "ready"),
      makeTicket("alpha", "10-tenth.md", "ready"),
      makeTicket("alpha", "02-second.md", "ready"),
      makeTicket("alpha", "01-first.md", "done"),
    ];

    const entries = evaluateQueue({
      tickets,
      openPullRequests: [],
      activeRun: null,
      localNotes: {},
    });

    assert.deepEqual(
      entries.map((entry) => entry.ticket.id),
      [
        "alpha/01-first",
        "alpha/02-second",
        "alpha/10-tenth",
        "beta/01-first-beta",
      ]
    );
    assert.equal(
      selectNextRunnableTicket(entries)?.ticket.id,
      "alpha/02-second"
    );
  });
});

describe("evaluateQueue — blocker gating", () => {
  it("keeps dependents blocked when a blocker is in review (open PR, not merged to main)", () => {
    const tickets = [
      makeTicket("software-factory-v0", "03-tracer-bullet.md", "ready"),
      makeTicket("software-factory-v0", "04-queue.md", "ready", "03"),
      makeTicket("software-factory-v0", "05-independent.md", "ready"),
    ];

    const entries = evaluateQueue({
      tickets,
      openPullRequests: [
        {
          number: 12,
          headRefName: "factory/software-factory-v0/03-tracer-bullet",
          url: "https://github.com/graf-semmel/no-more-css/pull/12",
          title: "03: Tracer bullet",
        },
      ],
      activeRun: null,
      localNotes: {},
    });

    const byId = new Map(entries.map((entry) => [entry.ticket.id, entry]));

    assert.equal(
      byId.get("software-factory-v0/03-tracer-bullet")?.state,
      "in review"
    );
    assert.equal(
      byId.get("software-factory-v0/03-tracer-bullet")?.runnable,
      false
    );

    const dependent = byId.get("software-factory-v0/04-queue");
    assert.equal(dependent?.state, "blocked");
    assert.equal(dependent?.runnable, false);
    assert.deepEqual(dependent?.unresolvedBlockers, [
      {
        spec: "software-factory-v0",
        number: 3,
        ticketId: "software-factory-v0/03-tracer-bullet",
        state: "in review",
      },
    ]);
    assert.match(dependent?.reason ?? "", /03-tracer-bullet \(in review\)/);

    // Independent unblocked ticket is selected next.
    assert.equal(
      selectNextRunnableTicket(entries)?.ticket.id,
      "software-factory-v0/05-independent"
    );
  });

  it("blocks dependents when blockers are ready, in progress, blocked, waiting for quota, draft, or missing", () => {
    const tickets = [
      makeTicket("spec-a", "01-ready.md", "ready"),
      makeTicket("spec-a", "02-in-progress.md", "ready"),
      makeTicket("spec-a", "03-locally-blocked.md", "ready"),
      makeTicket("spec-a", "04-quota.md", "ready"),
      makeTicket("spec-a", "05-draft.md", "draft"),
      makeTicket("spec-a", "06-done.md", "done"),
      makeTicket("spec-b", "01-wait-ready.md", "ready", "spec-a/01"),
      makeTicket("spec-b", "02-wait-progress.md", "ready", "spec-a/02"),
      makeTicket("spec-b", "03-wait-blocked.md", "ready", "spec-a/03"),
      makeTicket("spec-b", "04-wait-quota.md", "ready", "spec-a/04"),
      makeTicket("spec-b", "05-wait-draft.md", "ready", "spec-a/05"),
      makeTicket("spec-b", "06-wait-missing.md", "ready", "spec-a/99"),
      makeTicket("spec-b", "07-unblocked.md", "ready", "spec-a/06"),
    ];

    const entries = evaluateQueue({
      tickets,
      openPullRequests: [],
      activeRun: {
        runId: "run-active",
        pid: 1234,
        ticketId: "spec-a/02-in-progress",
        startedAt: "2026-11-30T01:00:00.000Z",
      },
      localNotes: {
        "spec-a/03-locally-blocked": {
          state: "blocked",
          reason: "npm run check failed",
          logPath: "factory/.logs/run-fail.stderr.log",
        },
        "spec-a/04-quota": {
          state: "waiting for quota",
          reason: "5h Gemini quota exhausted",
        },
      },
    });

    const byId = new Map(entries.map((entry) => [entry.ticket.id, entry]));

    assert.equal(byId.get("spec-b/01-wait-ready")?.state, "blocked");
    assert.equal(
      byId.get("spec-b/01-wait-ready")?.unresolvedBlockers[0]?.state,
      "ready"
    );

    assert.equal(byId.get("spec-b/02-wait-progress")?.state, "blocked");
    assert.equal(
      byId.get("spec-b/02-wait-progress")?.unresolvedBlockers[0]?.state,
      "in progress"
    );

    assert.equal(byId.get("spec-b/03-wait-blocked")?.state, "blocked");
    assert.equal(
      byId.get("spec-b/03-wait-blocked")?.unresolvedBlockers[0]?.state,
      "blocked"
    );

    assert.equal(byId.get("spec-b/04-wait-quota")?.state, "blocked");
    assert.equal(
      byId.get("spec-b/04-wait-quota")?.unresolvedBlockers[0]?.state,
      "waiting for quota"
    );

    assert.equal(byId.get("spec-b/05-wait-draft")?.state, "blocked");
    assert.equal(
      byId.get("spec-b/05-wait-draft")?.unresolvedBlockers[0]?.state,
      "draft"
    );

    assert.equal(byId.get("spec-b/06-wait-missing")?.state, "blocked");
    assert.equal(
      byId.get("spec-b/06-wait-missing")?.unresolvedBlockers[0]?.state,
      "missing"
    );

    assert.equal(byId.get("spec-b/07-unblocked")?.state, "ready");
    assert.equal(byId.get("spec-b/07-unblocked")?.runnable, true);
  });
});

describe("evaluateQueue — derived ticket states and retry rules", () => {
  it("derives all states with proper precedence and treats unblocked waiting for quota as runnable", () => {
    const tickets = [
      makeTicket("s", "01-done-with-stale-note.md", "done"),
      makeTicket("s", "02-quota-retryable.md", "ready", "01"),
      makeTicket("s", "03-quota-but-blocked.md", "ready", "04"),
      makeTicket("s", "04-locally-blocked.md", "ready"),
      makeTicket("s", "05-unknown-status.md", "weird"),
      makeTicket("s", "06-draft.md", "draft"),
    ];

    const entries = evaluateQueue({
      tickets,
      openPullRequests: [],
      activeRun: null,
      localNotes: {
        "s/01-done-with-stale-note": {
          state: "blocked",
          reason: "old failure before merge",
        },
        "s/02-quota-retryable": {
          state: "waiting for quota",
          reason: "RESOURCE_EXHAUSTED",
          logPath: "factory/.logs/quota.stderr.log",
        },
        "s/03-quota-but-blocked": {
          state: "waiting for quota",
        },
        "s/04-locally-blocked": {
          state: "blocked",
          reason: "Typecheck failed",
          logPath: "factory/.logs/fail.stderr.log",
        },
      },
    });

    const byId = new Map(entries.map((entry) => [entry.ticket.id, entry]));

    assert.equal(byId.get("s/01-done-with-stale-note")?.state, "done");
    assert.equal(byId.get("s/01-done-with-stale-note")?.runnable, false);

    assert.equal(byId.get("s/02-quota-retryable")?.state, "waiting for quota");
    assert.equal(byId.get("s/02-quota-retryable")?.runnable, true);
    assert.equal(
      byId.get("s/02-quota-retryable")?.logPath,
      "factory/.logs/quota.stderr.log"
    );

    assert.equal(byId.get("s/03-quota-but-blocked")?.state, "blocked");
    assert.equal(byId.get("s/03-quota-but-blocked")?.runnable, false);

    assert.equal(byId.get("s/04-locally-blocked")?.state, "blocked");
    assert.equal(byId.get("s/04-locally-blocked")?.reason, "Typecheck failed");
    assert.equal(
      byId.get("s/04-locally-blocked")?.logPath,
      "factory/.logs/fail.stderr.log"
    );

    assert.equal(byId.get("s/05-unknown-status")?.state, "blocked");
    assert.equal(byId.get("s/06-draft")?.state, "draft");

    assert.equal(
      selectNextRunnableTicket(entries)?.ticket.id,
      "s/02-quota-retryable"
    );
  });

  it("marks a waiting-for-quota ticket as in progress while an active run is retrying it", () => {
    const tickets = [makeTicket("s", "01-retry.md", "ready")];
    const entries = evaluateQueue({
      tickets,
      openPullRequests: [],
      activeRun: {
        runId: "run-retry",
        pid: 4321,
        ticketId: "s/01-retry",
        startedAt: "2026-11-30T02:00:00.000Z",
      },
      localNotes: {
        "s/01-retry": { state: "waiting for quota" },
      },
    });

    assert.equal(entries[0].state, "in progress");
    assert.equal(entries[0].runnable, false);
    assert.equal(selectNextRunnableTicket(entries), null);
  });

  it("blocks tickets with unignored closed-unmerged PRs and restores them to ready once ignored", () => {
    const tickets = [
      makeTicket("s", "01-closed-pr.md", "ready"),
      makeTicket("s", "02-dependent.md", "ready", "01"),
      makeTicket("s", "03-merged-pr-ignored.md", "ready"),
      makeTicket("s", "04-open-pr-wins.md", "ready"),
    ];
    const closedPullRequests = [
      {
        number: 10,
        headRefName: "factory/s/01-closed-pr",
        url: "https://github.com/graf-semmel/no-more-css/pull/10",
        title: "01-closed-pr",
        mergedAt: null,
      },
      {
        number: 11,
        headRefName: "factory/s/03-merged-pr-ignored",
        url: "https://github.com/graf-semmel/no-more-css/pull/11",
        title: "03-merged-pr-ignored",
        mergedAt: "2026-11-30T10:00:00Z",
      },
      {
        number: 12,
        headRefName: "factory/s/04-open-pr-wins",
        url: "https://github.com/graf-semmel/no-more-css/pull/12",
        title: "04-open-pr-wins (old closed)",
        mergedAt: null,
      },
    ];
    const openPullRequests = [
      {
        number: 13,
        headRefName: "factory/s/04-open-pr-wins",
        url: "https://github.com/graf-semmel/no-more-css/pull/13",
        title: "04-open-pr-wins (new open)",
      },
    ];

    const blockedEntries = evaluateQueue({
      tickets,
      openPullRequests,
      closedPullRequests,
      ignoredClosedPrs: {},
      activeRun: null,
      localNotes: {},
    });
    const blockedById = new Map(
      blockedEntries.map((entry) => [entry.ticket.id, entry])
    );

    assert.equal(blockedById.get("s/01-closed-pr")?.state, "blocked");
    assert.equal(blockedById.get("s/01-closed-pr")?.runnable, false);
    assert.match(
      blockedById.get("s/01-closed-pr")?.reason ?? "",
      /PR #10 closed unmerged/
    );
    assert.equal(blockedById.get("s/02-dependent")?.state, "blocked");
    assert.equal(
      blockedById.get("s/02-dependent")?.unresolvedBlockers[0]?.state,
      "blocked"
    );
    // Merged PRs never block a ticket.
    assert.equal(blockedById.get("s/03-merged-pr-ignored")?.state, "ready");
    // Open PR takes precedence over older closed PR on the same branch.
    assert.equal(blockedById.get("s/04-open-pr-wins")?.state, "in review");
    assert.equal(
      selectNextRunnableTicket(blockedEntries)?.ticket.id,
      "s/03-merged-pr-ignored"
    );

    // After factory unblock records PR #10 as ignored, s/01-closed-pr returns to ready.
    const unblockedEntries = evaluateQueue({
      tickets,
      openPullRequests,
      closedPullRequests,
      ignoredClosedPrs: { "s/01-closed-pr": [10] },
      activeRun: null,
      localNotes: {},
    });
    const unblockedById = new Map(
      unblockedEntries.map((entry) => [entry.ticket.id, entry])
    );
    assert.equal(unblockedById.get("s/01-closed-pr")?.state, "ready");
    assert.equal(unblockedById.get("s/01-closed-pr")?.runnable, true);
    assert.equal(
      selectNextRunnableTicket(unblockedEntries)?.ticket.id,
      "s/01-closed-pr"
    );
  });
});

describe("formatFactoryStatus", () => {
  it("renders active run, live activity, and all queue entries", () => {
    const tickets = [
      makeTicket("s", "01-done.md", "done"),
      makeTicket("s", "02-active.md", "ready", "01"),
      makeTicket("s", "03-review.md", "ready", "01"),
      makeTicket("s", "04-waiting.md", "ready", "03"),
    ];
    const activeRun = {
      runId: "2026-11-30T01-00-00-000Z-abc123",
      pid: 9876,
      ticketId: "s/02-active",
      startedAt: "2026-11-30T01:00:00.000Z",
    };
    const entries = evaluateQueue({
      tickets,
      openPullRequests: [
        {
          number: 55,
          headRefName: "factory/s/03-review",
          url: "https://github.com/graf-semmel/no-more-css/pull/55",
          title: "03-review",
        },
      ],
      activeRun,
      localNotes: {},
    });

    const output = formatFactoryStatus({
      entries,
      activeRun,
      liveStatus: {
        runId: activeRun.runId,
        pid: activeRun.pid,
        ticketId: "s/02-active",
        ticketPath: ".scratch/s/issues/02-active.md",
        branch: "factory/s/02-active",
        model: "gemini-pro-orchestrator-neon",
        phase: "running_agent",
        startedAt: activeRun.startedAt,
        updatedAt: "2026-11-30T01:01:00.000Z",
        finishedAt: null,
        conversationId: "conv-1",
        stdoutLogPath: "factory/.logs/2026-11-30T01-00-00-000Z-abc123.jsonl",
        stderrLogPath:
          "factory/.logs/2026-11-30T01-00-00-000Z-abc123.stderr.log",
        activity: {
          stepIndex: 5,
          stepType: "tool",
          state: "ACTIVE",
          toolName: "edit_file",
          summary: "Running tool edit_file (factory/queue.ts)",
          updatedAt: "2026-11-30T01:01:00.000Z",
        },
        error: null,
        pullRequestUrl: null,
      },
    });

    assert.match(
      output,
      /Active run: 2026-11-30T01-00-00-000Z-abc123 \(PID 9876\)/
    );
    assert.match(output, /Phase:\s+running_agent/);
    assert.match(
      output,
      /\[step 5\] Running tool edit_file \(factory\/queue\.ts\)/
    );
    assert.match(output, /\[done\].*s\/01-done/);
    assert.match(output, /\[in progress\].*s\/02-active/);
    assert.match(output, /\[in review\].*s\/03-review.*PR #55/);
    assert.match(
      output,
      /\[blocked\].*s\/04-waiting.*s\/03-review \(in review\)/
    );
  });

  it("renders scanning state rather than a completed ticket when between serial runs on the same PID", () => {
    const output = formatFactoryStatus({
      entries: [],
      activeRun: {
        runId: "lock-run-1",
        pid: 9876,
        ticketId: null,
        startedAt: "2026-11-30T01:00:00.000Z",
      },
      liveStatus: {
        runId: "ticket-run-1",
        pid: 9876,
        ticketId: "s/01-finished",
        ticketPath: ".scratch/s/issues/01-finished.md",
        branch: "factory/s/01-finished",
        model: "gemini-pro-orchestrator-neon",
        phase: "completed",
        startedAt: "2026-11-30T01:00:00.000Z",
        updatedAt: "2026-11-30T01:02:00.000Z",
        finishedAt: "2026-11-30T01:02:00.000Z",
        conversationId: "conv-1",
        stdoutLogPath: "factory/.logs/ticket-run-1.jsonl",
        stderrLogPath: "factory/.logs/ticket-run-1.stderr.log",
        activity: null,
        error: null,
        pullRequestUrl: "https://github.com/graf-semmel/no-more-css/pull/1",
      },
    });

    assert.match(output, /Active run: lock-run-1 \(PID 9876\)/);
    assert.match(output, /Ticket:\s+\(scanning queue\)/);
    assert.doesNotMatch(output, /s\/01-finished/);
    assert.doesNotMatch(output, /Phase:\s+completed/);
  });

  it("renders idle state when no run is active", () => {
    const output = formatFactoryStatus({
      entries: [],
      activeRun: null,
      liveStatus: null,
    });

    assert.match(output, /Active run: none/);
    assert.match(output, /Activity:\s+none/);
    assert.match(output, /Queue \(0 tickets\):/);
    assert.match(output, /\(no tickets found on origin\/main\)/);
  });
});
