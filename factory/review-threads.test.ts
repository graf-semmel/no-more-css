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
  resolveReviewThreadsGitHubToken,
  validateReplyAction,
} from "./review-threads.ts";
import type {
  PullRequestReviewReport,
  ReviewThread,
  ReviewThreadComment,
} from "./review-threads.ts";

function makeFactoryFixComments(rounds: number): ReviewThreadComment[] {
  const comments: ReviewThreadComment[] = [];
  for (let round = 1; round <= rounds; round += 1) {
    comments.push({
      id: `human-${round}`,
      body: `Human feedback round ${round}`,
      authorLogin: "human",
      createdAt: null,
    });
    comments.push({
      id: `fix-${round}`,
      body: `Round ${round} reply\n\n${FACTORY_FIX_MARKER}`,
      authorLogin: "bot",
      createdAt: null,
    });
  }
  return comments;
}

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
      comments: makeFactoryFixComments(1),
    });
    const round2 = makeThread({
      id: "t2",
      comments: makeFactoryFixComments(2),
    });

    assert.equal(classifyReviewThread(round0), "actionable");
    assert.equal(classifyReviewThread(round1), "actionable");
    assert.equal(classifyReviewThread(round2), "cap_reached");
  });

  it("classifies unresolved outdated threads as outdated, marks awaitingHuman when already replied, excludes resolved threads, and enforces cap on outdated threads with >= 2 replies", () => {
    const resolved = makeThread({ id: "resolved", isResolved: true });
    const outdatedFresh = makeThread({ id: "outdated", isOutdated: true });
    const outdatedAlreadyReplied = makeThread({
      id: "outdated-replied",
      isOutdated: true,
      comments: makeFactoryFixComments(1),
    });
    const outdatedAtCap = makeThread({
      id: "outdated-cap",
      isOutdated: true,
      comments: makeFactoryFixComments(2),
    });
    const actionable = makeThread({ id: "active" });

    assert.equal(classifyReviewThread(resolved), "resolved");
    assert.equal(classifyReviewThread(outdatedFresh), "outdated");
    assert.equal(classifyReviewThread(outdatedAlreadyReplied), "outdated");
    assert.equal(classifyReviewThread(outdatedAtCap), "cap_reached");

    const grouped = classifyPullRequestThreads([
      resolved,
      outdatedFresh,
      outdatedAlreadyReplied,
      outdatedAtCap,
      actionable,
    ]);
    assert.deepEqual(
      grouped.actionable.map((item) => item.thread.id),
      ["active"]
    );
    assert.deepEqual(
      grouped.outdated.map((item) => ({
        id: item.thread.id,
        awaitingHuman: item.awaitingHuman,
      })),
      [
        { id: "outdated", awaitingHuman: false },
        { id: "outdated-replied", awaitingHuman: true },
      ]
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
        comments: makeFactoryFixComments(2),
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
  const openFactoryPr = {
    number: 42,
    state: "OPEN",
    headRefName: "factory/software-factory-v0/06-fix-review-threads-skill",
  };

  it("allows fix replies on active threads and threads newly marked outdated after push, while refusing resolved, cap-reached, duplicate outdated, and non-factory PRs", () => {
    const actionable = makeThread({ id: "t-act" });
    const newlyOutdatedAfterPush = makeThread({
      id: "t-pushed",
      isOutdated: true,
    });
    const outdatedAlreadyReplied = makeThread({
      id: "t-out-dup",
      isOutdated: true,
      comments: makeFactoryFixComments(1),
    });
    const resolved = makeThread({ id: "t-res", isResolved: true });
    const capReached = makeThread({
      id: "t-cap",
      comments: makeFactoryFixComments(2),
    });

    assert.doesNotThrow(() =>
      validateReplyAction(actionable, {
        outdated: false,
        pullRequest: openFactoryPr,
      })
    );
    assert.doesNotThrow(() =>
      validateReplyAction(newlyOutdatedAfterPush, {
        outdated: false,
        pullRequest: openFactoryPr,
      })
    );
    assert.doesNotThrow(() =>
      validateReplyAction(newlyOutdatedAfterPush, {
        outdated: true,
        pullRequest: openFactoryPr,
      })
    );

    assert.throws(
      () =>
        validateReplyAction(outdatedAlreadyReplied, {
          outdated: true,
          pullRequest: openFactoryPr,
        }),
      /already/i
    );
    assert.throws(
      () =>
        validateReplyAction(resolved, {
          outdated: false,
          pullRequest: openFactoryPr,
        }),
      /already resolved/i
    );
    assert.throws(
      () =>
        validateReplyAction(capReached, {
          outdated: false,
          pullRequest: openFactoryPr,
        }),
      /cap/i
    );
    assert.throws(
      () =>
        validateReplyAction(capReached, {
          outdated: true,
          pullRequest: openFactoryPr,
        }),
      /cap/i
    );
    assert.throws(
      () =>
        validateReplyAction(actionable, {
          outdated: true,
          pullRequest: openFactoryPr,
        }),
      /active/i
    );
    assert.throws(
      () =>
        validateReplyAction(actionable, {
          outdated: false,
          branchPrefix: "factory/",
          pullRequest: {
            number: 7,
            state: "OPEN",
            headRefName: "feat/manual",
          },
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

describe("resolveReviewThreadsGitHubToken", () => {
  it("loads githubTokenKeychain from factory/config.json and resolves env, Keychain, not_found, and error paths", async () => {
    const tmpDir = await fs.mkdtemp(
      path.join(os.tmpdir(), "factory-review-token-")
    );
    try {
      await fs.mkdir(path.join(tmpDir, "factory"), { recursive: true });
      await fs.writeFile(
        path.join(tmpDir, "factory", "config.json"),
        JSON.stringify(
          {
            models: {
              implement: "gemini-pro-orchestrator-neon",
              fixReviewThreads: "gemini-4-hydrogen-high",
              fallback: "gemini-4-neon-high",
            },
            timeLimitMinutes: 30,
            branchPrefix: "factory/",
            checkCommand: "npm run check",
            githubTokenKeychain: {
              service: "no-more-css-factory-github-token",
              account: "factory",
            },
            sandbox: {
              mode: "accept-edits",
              enableTerminalSandbox: true,
              toolPermission: "proceed-in-sandbox",
              extraAllowedPermissions: [],
            },
          },
          null,
          2
        ),
        "utf8"
      );

      let keychainCalls = 0;
      const fromEnv = await resolveReviewThreadsGitHubToken(tmpDir, {
        env: { FACTORY_GITHUB_TOKEN: "pat-env" },
        platform: "darwin",
        readKeychain: async () => {
          keychainCalls += 1;
          return { status: "found", password: "pat-keychain" };
        },
      });
      assert.equal(fromEnv, "pat-env");
      assert.equal(keychainCalls, 0);

      const fromKeychain = await resolveReviewThreadsGitHubToken(tmpDir, {
        env: {},
        platform: "darwin",
        readKeychain: async (keychain) => {
          assert.deepEqual(keychain, {
            service: "no-more-css-factory-github-token",
            account: "factory",
          });
          return { status: "found", password: "pat-keychain\n" };
        },
      });
      assert.equal(fromKeychain, "pat-keychain");

      const warnings: string[] = [];
      const notFound = await resolveReviewThreadsGitHubToken(tmpDir, {
        env: {},
        platform: "darwin",
        readKeychain: async () => ({ status: "not_found" }),
        warn: (message) => warnings.push(message),
      });
      assert.equal(notFound, undefined);
      assert.equal(warnings.length, 0);

      const errored = await resolveReviewThreadsGitHubToken(tmpDir, {
        env: {},
        platform: "darwin",
        readKeychain: async () => ({
          status: "error",
          reason: "Keychain timed out",
        }),
        warn: (message) => warnings.push(message),
      });
      assert.equal(errored, undefined);
      assert.equal(warnings.length, 1);
      assert.match(warnings[0], /Keychain timed out/);
      assert.match(warnings[0], /gh default auth/);
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });
});
