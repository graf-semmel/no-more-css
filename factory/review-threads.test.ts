import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import type { OpenPullRequest } from "./github.ts";
import {
  FACTORY_FIX_MARKER,
  acquireReviewThreadsLock,
  classifyPullRequestThreads,
  classifyReviewThread,
  countFactoryFixReplies,
  filterFactoryPullRequests,
  formatFactoryReplyBody,
  formatOutdatedThreadReply,
  formatReviewThreadsSummary,
  parseReviewThreadsGraphqlResponse,
  releaseReviewThreadsLock,
  validateReplyAction,
} from "./review-threads.ts";
import type {
  PullRequestReviewReport,
  ReviewThread,
} from "./review-threads.ts";

function makeThread(overrides: Partial<ReviewThread> = {}): ReviewThread {
  return {
    id: "PRRT_1",
    isResolved: false,
    isOutdated: false,
    path: "src/button.css",
    line: 12,
    comments: [
      {
        id: "PRRC_1",
        body: "Please use --dim-2 instead of 8px.",
        authorLogin: "reviewer",
        createdAt: "2026-12-01T00:00:00Z",
      },
    ],
    ...overrides,
  };
}

describe("filterFactoryPullRequests", () => {
  it("keeps only open PRs whose headRefName starts with the configured branchPrefix", () => {
    const prs: OpenPullRequest[] = [
      {
        number: 10,
        headRefName: "factory/software-factory-v0/03-tracer-bullet",
        url: "https://github.com/graf-semmel/no-more-css/pull/10",
        title: "Tracer bullet",
      },
      {
        number: 11,
        headRefName: "feat/manual-pr",
        url: "https://github.com/graf-semmel/no-more-css/pull/11",
        title: "Manual PR",
      },
      {
        number: 12,
        headRefName: "my-factory/not-a-prefix",
        url: "https://github.com/graf-semmel/no-more-css/pull/12",
        title: "Non-prefix match",
      },
      {
        number: 13,
        headRefName: "factory/other-spec/01-task",
        url: "https://github.com/graf-semmel/no-more-css/pull/13",
        title: "Other factory PR",
      },
    ];

    const filtered = filterFactoryPullRequests(prs, "factory/");
    assert.deepEqual(
      filtered.map((pr) => pr.number),
      [10, 13]
    );
  });
});

describe("countFactoryFixReplies / classifyReviewThread / classifyPullRequestThreads", () => {
  it("counts comments embedding <!-- factory-fix --> (counting each marked comment once)", () => {
    const count = countFactoryFixReplies([
      { body: "Please adjust the padding." },
      { body: `Updated padding.\n\n${FACTORY_FIX_MARKER}` },
      { body: "Still slightly off." },
      { body: `Adjusted again.\n${FACTORY_FIX_MARKER}\n${FACTORY_FIX_MARKER}` },
    ]);

    assert.equal(count, 2);
  });

  it("classifies active threads with 0 or 1 prior fix replies as actionable and refuses a 3rd round at >= 2", () => {
    const round0 = makeThread({ id: "t0" });
    const round1 = makeThread({
      id: "t1",
      comments: [
        {
          id: "c1",
          body: "Review comment",
          authorLogin: "human",
          createdAt: null,
        },
        {
          id: "c2",
          body: `Round 1 fix\n\n${FACTORY_FIX_MARKER}`,
          authorLogin: "bot",
          createdAt: null,
        },
      ],
    });
    const round2 = makeThread({
      id: "t2",
      comments: [
        {
          id: "c1",
          body: "Review comment",
          authorLogin: "human",
          createdAt: null,
        },
        {
          id: "c2",
          body: `Round 1 fix\n\n${FACTORY_FIX_MARKER}`,
          authorLogin: "bot",
          createdAt: null,
        },
        {
          id: "c3",
          body: "Still not right",
          authorLogin: "human",
          createdAt: null,
        },
        {
          id: "c4",
          body: `Round 2 fix\n\n${FACTORY_FIX_MARKER}`,
          authorLogin: "bot",
          createdAt: null,
        },
      ],
    });

    assert.equal(classifyReviewThread(round0), "actionable");
    assert.equal(classifyReviewThread(round1), "actionable");
    assert.equal(classifyReviewThread(round2), "cap_reached");
  });

  it("classifies unresolved outdated threads as outdated, excludes resolved threads, and enforces cap on outdated threads with >= 2 replies", () => {
    const resolved = makeThread({ id: "resolved", isResolved: true });
    const outdatedFresh = makeThread({ id: "outdated", isOutdated: true });
    const outdatedAtCap = makeThread({
      id: "outdated-cap",
      isOutdated: true,
      comments: [
        {
          id: "c1",
          body: `First\n\n${FACTORY_FIX_MARKER}`,
          authorLogin: "bot",
          createdAt: null,
        },
        {
          id: "c2",
          body: `Second\n\n${FACTORY_FIX_MARKER}`,
          authorLogin: "bot",
          createdAt: null,
        },
      ],
    });
    const actionable = makeThread({ id: "active" });

    assert.equal(classifyReviewThread(resolved), "resolved");
    assert.equal(classifyReviewThread(outdatedFresh), "outdated");
    assert.equal(classifyReviewThread(outdatedAtCap), "cap_reached");

    const grouped = classifyPullRequestThreads([
      resolved,
      outdatedFresh,
      outdatedAtCap,
      actionable,
    ]);
    assert.deepEqual(
      grouped.actionable.map((item) => item.thread.id),
      ["active"]
    );
    assert.deepEqual(
      grouped.outdated.map((item) => item.thread.id),
      ["outdated"]
    );
    assert.deepEqual(
      grouped.capReached.map((item) => item.thread.id),
      ["outdated-cap"]
    );
    assert.equal(grouped.capReached[0].factoryFixCount, 2);
  });
});

describe("formatFactoryReplyBody / formatOutdatedThreadReply", () => {
  it("appends <!-- factory-fix --> once, rejects empty replies, and formats outdated replies with the marker", () => {
    const formatted = formatFactoryReplyBody("  Switched to --dim-2.  ");
    assert.equal(formatted, `Switched to --dim-2.\n\n${FACTORY_FIX_MARKER}`);

    const alreadyMarked = formatFactoryReplyBody(
      `Already marked.\n\n${FACTORY_FIX_MARKER}`
    );
    assert.equal(alreadyMarked, `Already marked.\n\n${FACTORY_FIX_MARKER}`);

    assert.throws(() => formatFactoryReplyBody("   \n  "), /empty/i);

    const outdated = formatOutdatedThreadReply();
    assert.match(outdated, /outdated/i);
    assert.ok(outdated.includes(FACTORY_FIX_MARKER));
  });
});

describe("parseReviewThreadsGraphqlResponse", () => {
  it("parses review threads, comments, line fallback, and pagination cursors, and rejects malformed payloads", () => {
    const payload = JSON.stringify({
      data: {
        repository: {
          pullRequest: {
            reviewThreads: {
              pageInfo: {
                hasNextPage: true,
                endCursor: "cursor-1",
              },
              nodes: [
                {
                  id: "PRRT_A",
                  isResolved: false,
                  isOutdated: true,
                  path: "src/card.css",
                  line: null,
                  originalLine: 44,
                  comments: {
                    nodes: [
                      {
                        id: "PRRC_1",
                        body: "Old comment",
                        createdAt: "2026-12-01T10:00:00Z",
                        author: { login: "alice" },
                      },
                      {
                        id: "PRRC_2",
                        body: `Flagged\n\n${FACTORY_FIX_MARKER}`,
                        createdAt: "2026-12-01T10:05:00Z",
                        author: null,
                      },
                    ],
                  },
                },
              ],
            },
          },
        },
      },
    });

    const parsed = parseReviewThreadsGraphqlResponse(payload);
    assert.equal(parsed.hasNextPage, true);
    assert.equal(parsed.endCursor, "cursor-1");
    assert.equal(parsed.threads.length, 1);
    assert.equal(parsed.threads[0].id, "PRRT_A");
    assert.equal(parsed.threads[0].isOutdated, true);
    assert.equal(parsed.threads[0].line, 44);
    assert.equal(parsed.threads[0].comments[0].authorLogin, "alice");
    assert.equal(parsed.threads[0].comments[1].authorLogin, null);

    assert.throws(
      () => parseReviewThreadsGraphqlResponse(JSON.stringify({ data: {} })),
      /reviewThreads/i
    );
  });
});

describe("formatReviewThreadsSummary", () => {
  it("renders actionable, outdated, and cap-reached threads per PR and handles empty PR lists", () => {
    assert.match(
      formatReviewThreadsSummary([]),
      /No open factory pull requests/i
    );

    const pr: OpenPullRequest = {
      number: 42,
      headRefName: "factory/software-factory-v0/06-fix-review-threads-skill",
      url: "https://github.com/graf-semmel/no-more-css/pull/42",
      title: "Fix review threads",
    };

    const grouped = classifyPullRequestThreads([
      makeThread({ id: "t-act", path: "factory/review-threads.ts", line: 10 }),
      makeThread({
        id: "t-out",
        isOutdated: true,
        path: "factory/review-threads.ts",
        line: 20,
      }),
      makeThread({
        id: "t-cap",
        path: "factory/review-threads.ts",
        line: 30,
        comments: [
          {
            id: "c1",
            body: `R1\n\n${FACTORY_FIX_MARKER}`,
            authorLogin: "bot",
            createdAt: null,
          },
          {
            id: "c2",
            body: `R2\n\n${FACTORY_FIX_MARKER}`,
            authorLogin: "bot",
            createdAt: null,
          },
        ],
      }),
    ]);

    const report: PullRequestReviewReport = {
      pullRequest: pr,
      ...grouped,
    };

    const summary = formatReviewThreadsSummary([report]);
    assert.match(summary, /PR #42/);
    assert.match(summary, /t-act/);
    assert.match(summary, /t-out/);
    assert.match(summary, /t-cap/);
    assert.match(summary, /1 actionable, 1 outdated, 1 cap-reached/);
  });
});

describe("acquireReviewThreadsLock / releaseReviewThreadsLock", () => {
  it("prevents concurrent invocations while lock lease is active, ignores wrong runId releases, and replaces expired locks", async () => {
    const tmpDir = await fs.mkdtemp(
      path.join(os.tmpdir(), "factory-review-lock-")
    );
    const lockPath = path.join(tmpDir, ".state", "review-threads.lock.json");
    const baseTime = Date.now();

    try {
      await acquireReviewThreadsLock(lockPath, "review-run-1", {
        ttlMs: 30 * 60 * 1000,
        now: () => baseTime,
      });

      // Another invocation 5 minutes later must be rejected even if the original CLI exited.
      await assert.rejects(
        () =>
          acquireReviewThreadsLock(lockPath, "review-run-2", {
            ttlMs: 30 * 60 * 1000,
            now: () => baseTime + 5 * 60 * 1000,
          }),
        /already running/i
      );

      // Releasing with a non-matching runId keeps the active lock intact.
      await releaseReviewThreadsLock(lockPath, "wrong-run-id");
      await fs.access(lockPath);

      // After the lease expires, a stale lock is replaced cleanly.
      await fs.writeFile(
        lockPath,
        JSON.stringify({
          pid: 999999,
          runId: "expired-run",
          startedAt: new Date(baseTime - 2 * 60 * 60 * 1000).toISOString(),
        }),
        "utf8"
      );

      await acquireReviewThreadsLock(lockPath, "review-run-3", {
        ttlMs: 30 * 60 * 1000,
        now: () => baseTime,
      });

      // Releasing with the owning runId deletes the lock file.
      await releaseReviewThreadsLock(lockPath, "review-run-3");
      await assert.rejects(() => fs.access(lockPath));
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });
});

describe("validateReplyAction", () => {
  it("enforces resolved, 2-round cap, and outdated/actionable mode checks before posting a reply", () => {
    const actionable = makeThread({ id: "t-act" });
    const outdated = makeThread({ id: "t-out", isOutdated: true });
    const resolved = makeThread({ id: "t-res", isResolved: true });
    const capReached = makeThread({
      id: "t-cap",
      comments: [
        {
          id: "c1",
          body: `r1 ${FACTORY_FIX_MARKER}`,
          authorLogin: "bot",
          createdAt: null,
        },
        {
          id: "c2",
          body: `r2 ${FACTORY_FIX_MARKER}`,
          authorLogin: "bot",
          createdAt: null,
        },
      ],
    });

    assert.doesNotThrow(() =>
      validateReplyAction(actionable, { outdated: false })
    );
    assert.doesNotThrow(() =>
      validateReplyAction(outdated, { outdated: true })
    );

    assert.throws(
      () => validateReplyAction(resolved, { outdated: false }),
      /already resolved/i
    );
    assert.throws(
      () => validateReplyAction(capReached, { outdated: false }),
      /cap/i
    );
    assert.throws(
      () => validateReplyAction(capReached, { outdated: true }),
      /cap/i
    );
    assert.throws(
      () => validateReplyAction(outdated, { outdated: false }),
      /outdated/i
    );
    assert.throws(
      () => validateReplyAction(actionable, { outdated: true }),
      /active/i
    );
    assert.throws(
      () =>
        validateReplyAction(actionable, {
          outdated: false,
          branchPrefix: "factory/",
          pullRequest: { number: 7, state: "OPEN", headRefName: "feat/manual" },
        }),
      /factory\//i
    );
    assert.throws(
      () =>
        validateReplyAction(actionable, {
          outdated: false,
          branchPrefix: "factory/",
          pullRequest: {
            number: 8,
            state: "CLOSED",
            headRefName: "factory/spec/01-ticket",
          },
        }),
      /open/i
    );
  });
});
