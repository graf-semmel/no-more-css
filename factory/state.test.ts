import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import {
  applyUnblockToState,
  assertAllowedTicketStateTransition,
  clearWaitingForQuotaNote,
  createEmptyFactoryState,
  filterClosedUnmergedPullRequests,
  findUnignoredClosedUnmergedPullRequests,
  isAllowedTicketStateTransition,
  readFactoryState,
  recordBlockedNote,
  recordWaitingForQuotaNote,
  resolveTicketSelector,
  saveBlockedTicketNote,
  saveUnblockedTicketState,
  saveWaitingForQuotaNote,
  clearWaitingForQuotaTicketNote,
} from "./state.ts";
import { parseTicket } from "./tickets.ts";

describe("ticket state transitions", () => {
  it("allows valid lifecycle transitions from the spec and rejects invalid ones", () => {
    // Allowed transitions per spec Ticket states table
    assert.equal(isAllowedTicketStateTransition("draft", "ready"), true);
    assert.equal(isAllowedTicketStateTransition("ready", "in progress"), true);
    assert.equal(isAllowedTicketStateTransition("ready", "blocked"), true);
    assert.equal(
      isAllowedTicketStateTransition("in progress", "in review"),
      true
    );
    assert.equal(
      isAllowedTicketStateTransition("in progress", "blocked"),
      true
    );
    assert.equal(
      isAllowedTicketStateTransition("in progress", "waiting for quota"),
      true
    );
    assert.equal(isAllowedTicketStateTransition("in review", "done"), true);
    assert.equal(isAllowedTicketStateTransition("in review", "blocked"), true);
    assert.equal(isAllowedTicketStateTransition("blocked", "ready"), true);
    assert.equal(
      isAllowedTicketStateTransition("waiting for quota", "in progress"),
      true
    );
    assert.equal(
      isAllowedTicketStateTransition("waiting for quota", "ready"),
      true
    );

    // Disallowed transitions
    assert.equal(isAllowedTicketStateTransition("done", "ready"), false);
    assert.equal(isAllowedTicketStateTransition("done", "blocked"), false);
    assert.equal(isAllowedTicketStateTransition("done", "in progress"), false);
    assert.equal(
      isAllowedTicketStateTransition("blocked", "in progress"),
      false
    );
    assert.equal(isAllowedTicketStateTransition("blocked", "in review"), false);
    assert.equal(isAllowedTicketStateTransition("in progress", "done"), false);
    assert.equal(isAllowedTicketStateTransition("in review", "ready"), false);
    assert.equal(isAllowedTicketStateTransition("draft", "in progress"), false);

    assert.doesNotThrow(() =>
      assertAllowedTicketStateTransition("in review", "blocked")
    );
    assert.throws(
      () => assertAllowedTicketStateTransition("done", "ready"),
      /Invalid ticket state transition/
    );
  });
});

describe("quota retry clearing and local notes", () => {
  it("records blocked and waiting-for-quota notes and clears only waiting-for-quota notes on retry", () => {
    let state = createEmptyFactoryState();

    state = recordWaitingForQuotaNote(state, "spec/01-quota", {
      reason: "RESOURCE_EXHAUSTED (5h Gemini bucket)",
      logPath: "factory/.logs/run-1.stderr.log",
      updatedAt: "2026-12-01T10:00:00.000Z",
    });
    state = recordBlockedNote(state, "spec/02-failed", {
      reason: "npm run check failed",
      logPath: "factory/.logs/run-2.check.stderr.log",
      updatedAt: "2026-12-01T10:05:00.000Z",
    });

    assert.deepEqual(state.notes["spec/01-quota"], {
      state: "waiting for quota",
      reason: "RESOURCE_EXHAUSTED (5h Gemini bucket)",
      logPath: "factory/.logs/run-1.stderr.log",
      updatedAt: "2026-12-01T10:00:00.000Z",
    });
    assert.deepEqual(state.notes["spec/02-failed"], {
      state: "blocked",
      reason: "npm run check failed",
      logPath: "factory/.logs/run-2.check.stderr.log",
      updatedAt: "2026-12-01T10:05:00.000Z",
    });

    // Clearing waiting-for-quota removes the quota note but leaves blocked notes untouched.
    const clearedQuota = clearWaitingForQuotaNote(state, "spec/01-quota");
    assert.equal(clearedQuota.notes["spec/01-quota"], undefined);
    assert.equal(clearedQuota.notes["spec/02-failed"]?.state, "blocked");

    const unchangedBlocked = clearWaitingForQuotaNote(
      clearedQuota,
      "spec/02-failed"
    );
    assert.equal(unchangedBlocked.notes["spec/02-failed"]?.state, "blocked");
  });
});

describe("closed-unmerged PR detection and unblock filtering", () => {
  const closedPrs = [
    {
      number: 11,
      headRefName: "factory/spec/01-task",
      url: "https://github.com/graf-semmel/no-more-css/pull/11",
      title: "01: Task (merged)",
      mergedAt: "2026-11-29T12:00:00Z",
    },
    {
      number: 12,
      headRefName: "factory/spec/01-task",
      url: "https://github.com/graf-semmel/no-more-css/pull/12",
      title: "01: Task (closed unmerged #1)",
      mergedAt: null,
    },
    {
      number: 15,
      headRefName: "factory/spec/01-task",
      url: "https://github.com/graf-semmel/no-more-css/pull/15",
      title: "01: Task (closed unmerged #2)",
      mergedAt: null,
    },
    {
      number: 16,
      headRefName: "factory/spec/02-other",
      url: "https://github.com/graf-semmel/no-more-css/pull/16",
      title: "02: Other (closed unmerged)",
      mergedAt: null,
    },
  ];

  it("detects only closed-unmerged PRs (mergedAt === null) for a ticket branch", () => {
    const unmerged = filterClosedUnmergedPullRequests(closedPrs);
    assert.deepEqual(
      unmerged.map((pr) => pr.number),
      [12, 15, 16]
    );

    const blockingFor01 = findUnignoredClosedUnmergedPullRequests(
      "factory/spec/01-task",
      "spec/01-task",
      closedPrs,
      {}
    );
    assert.deepEqual(
      blockingFor01.map((pr) => pr.number),
      [15, 12]
    );
  });

  it("clears blocked note and filters ignored closed PRs after factory unblock, while still catching newer closed PRs", () => {
    let state = recordBlockedNote(createEmptyFactoryState(), "spec/01-task", {
      reason: "PR #12 closed unmerged",
      updatedAt: "2026-12-01T10:00:00.000Z",
    });

    // Unblock ignores PR #12 and #15.
    state = applyUnblockToState(state, "spec/01-task", [15, 12, 12]);
    assert.equal(state.notes["spec/01-task"], undefined);
    assert.deepEqual(state.ignoredClosedPrs["spec/01-task"], [12, 15]);

    const afterUnblock = findUnignoredClosedUnmergedPullRequests(
      "factory/spec/01-task",
      "spec/01-task",
      closedPrs,
      state.ignoredClosedPrs
    );
    assert.deepEqual(afterUnblock, []);

    // A later closed-unmerged PR #20 is not in the ignored list and blocks again.
    const withNewClosedPr = [
      ...closedPrs,
      {
        number: 20,
        headRefName: "factory/spec/01-task",
        url: "https://github.com/graf-semmel/no-more-css/pull/20",
        title: "01: Task (retry closed unmerged)",
        mergedAt: null,
      },
    ];
    const reblocked = findUnignoredClosedUnmergedPullRequests(
      "factory/spec/01-task",
      "spec/01-task",
      withNewClosedPr,
      state.ignoredClosedPrs
    );
    assert.deepEqual(
      reblocked.map((pr) => pr.number),
      [20]
    );
  });
});

describe("resolveTicketSelector", () => {
  const tickets = [
    parseTicket(
      ".scratch/alpha/issues/05-brakes.md",
      "# 05: Brakes\nStatus: ready\nBlocked by: None\n"
    ),
    parseTicket(
      ".scratch/beta/issues/05-other.md",
      "# 05: Other\nStatus: ready\nBlocked by: None\n"
    ),
    parseTicket(
      ".scratch/alpha/issues/06-unique.md",
      "# 06: Unique\nStatus: ready\nBlocked by: None\n"
    ),
  ];

  it("matches by ticket id, repo path, filename, spec/NN, or unambiguous numeric prefix", () => {
    assert.equal(
      resolveTicketSelector(tickets, "alpha/05-brakes").id,
      "alpha/05-brakes"
    );
    assert.equal(
      resolveTicketSelector(tickets, ".scratch/alpha/issues/05-brakes.md").id,
      "alpha/05-brakes"
    );
    assert.equal(
      resolveTicketSelector(tickets, "05-brakes.md").id,
      "alpha/05-brakes"
    );
    assert.equal(
      resolveTicketSelector(tickets, "alpha/05").id,
      "alpha/05-brakes"
    );
    assert.equal(resolveTicketSelector(tickets, "06").id, "alpha/06-unique");
    assert.equal(resolveTicketSelector(tickets, "6").id, "alpha/06-unique");
  });

  it("throws descriptive errors for ambiguous or unknown selectors", () => {
    assert.throws(
      () => resolveTicketSelector(tickets, "05"),
      /Ambiguous ticket selector/
    );
    assert.throws(
      () => resolveTicketSelector(tickets, "99"),
      /No ticket found/
    );
  });
});

describe("factory/.state persistence", () => {
  it("persists and reloads blocked notes, waiting-for-quota notes, and ignored closed PRs", async () => {
    const stateDir = await fs.mkdtemp(path.join(os.tmpdir(), "factory-state-"));
    try {
      assert.deepEqual(await readFactoryState(stateDir), {
        notes: {},
        ignoredClosedPrs: {},
      });

      await saveBlockedTicketNote(stateDir, "spec/01-fail", {
        reason: "Timeout after 30m",
        logPath: "factory/.logs/r1.stderr.log",
        updatedAt: "2026-12-01T10:00:00.000Z",
      });
      await saveWaitingForQuotaNote(stateDir, "spec/02-quota", {
        reason: "RESOURCE_EXHAUSTED",
        logPath: "factory/.logs/r2.stderr.log",
        updatedAt: "2026-12-01T10:01:00.000Z",
      });

      const loaded = await readFactoryState(stateDir);
      assert.equal(loaded.notes["spec/01-fail"]?.state, "blocked");
      assert.equal(loaded.notes["spec/01-fail"]?.reason, "Timeout after 30m");
      assert.equal(loaded.notes["spec/02-quota"]?.state, "waiting for quota");

      await clearWaitingForQuotaTicketNote(stateDir, "spec/02-quota");
      const afterQuotaClear = await readFactoryState(stateDir);
      assert.equal(afterQuotaClear.notes["spec/02-quota"], undefined);
      assert.equal(afterQuotaClear.notes["spec/01-fail"]?.state, "blocked");

      await saveUnblockedTicketState(stateDir, "spec/01-fail", [42, 41]);
      const afterUnblock = await readFactoryState(stateDir);
      assert.equal(afterUnblock.notes["spec/01-fail"], undefined);
      assert.deepEqual(afterUnblock.ignoredClosedPrs["spec/01-fail"], [41, 42]);
    } finally {
      await fs.rm(stateDir, { recursive: true, force: true });
    }
  });
});
