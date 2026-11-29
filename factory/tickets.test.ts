import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  findDisallowedTicketChanges,
  isTicketFilePath,
  parseTicket,
  selectFirstReadyTicket,
  setTicketStatusDone,
} from "./tickets.ts";

describe("parseTicket", () => {
  it("parses ticket identity, branch, status, and blockers from standard ticket markdown", () => {
    const content = [
      "# 03: Tracer bullet — factory start",
      "",
      "Status: ready",
      "Blocked by: 01 (Spike — Verify agy), 02 (Set up feedback loops)",
      "Spec: `.scratch/software-factory-v0/spec.md`",
      "",
      "## What to build",
      "Build it.",
    ].join("\n");

    const ticket = parseTicket(
      ".scratch/software-factory-v0/issues/03-tracer-bullet.md",
      content
    );

    assert.deepEqual(ticket, {
      id: "software-factory-v0/03-tracer-bullet",
      spec: "software-factory-v0",
      number: 3,
      filename: "03-tracer-bullet.md",
      path: ".scratch/software-factory-v0/issues/03-tracer-bullet.md",
      branch: "factory/software-factory-v0/03-tracer-bullet",
      title: "03: Tracer bullet — factory start",
      status: "ready",
      blockedBy: [
        { spec: "software-factory-v0", number: 1 },
        { spec: "software-factory-v0", number: 2 },
      ],
      specPath: ".scratch/software-factory-v0/spec.md",
    });
  });

  it("accepts bold **Status:** and **Blocked by:** variants and normalizes casing", () => {
    const content = [
      "# 01: First task",
      "",
      "**Status:** READY",
      "**Blocked by:** None (can start immediately)",
    ].join("\n");

    const ticket = parseTicket(
      ".scratch/alpha/issues/01-first-task.md",
      content,
      "custom/"
    );

    assert.equal(ticket.status, "ready");
    assert.deepEqual(ticket.blockedBy, []);
    assert.equal(ticket.branch, "custom/alpha/01-first-task");
    assert.equal(ticket.specPath, null);
  });

  it("parses cross-spec blockers and rejects invalid ticket paths", () => {
    const content = [
      "# 02: Depends on other spec",
      "Status: ready",
      "Blocked by: foundation/01 (Base setup), 01 (Local setup)",
    ].join("\n");

    const ticket = parseTicket(
      ".scratch/feature-b/issues/02-depends.md",
      content
    );

    assert.deepEqual(ticket.blockedBy, [
      { spec: "foundation", number: 1 },
      { spec: "feature-b", number: 1 },
    ]);
    assert.equal(
      isTicketFilePath(".scratch/feature-b/issues/02-depends.md"),
      true
    );
    assert.equal(isTicketFilePath(".scratch/feature-b/spec.md"), false);
    assert.equal(isTicketFilePath(".scratch/feature-b/issues/notes.md"), false);
    assert.throws(() => parseTicket("README.md", "Status: ready"));
  });
});

describe("selectFirstReadyTicket", () => {
  it("selects the oldest ready unblocked ticket ordered by spec then numeric prefix", () => {
    const tickets = [
      parseTicket(
        ".scratch/beta/issues/01-first-beta.md",
        "# 01: Beta\nStatus: ready\nBlocked by: None"
      ),
      parseTicket(
        ".scratch/alpha/issues/10-tenth.md",
        "# 10: Tenth\nStatus: ready\nBlocked by: None"
      ),
      parseTicket(
        ".scratch/alpha/issues/02-second.md",
        "# 02: Second\nStatus: ready\nBlocked by: 01"
      ),
      parseTicket(
        ".scratch/alpha/issues/01-first.md",
        "# 01: First\nStatus: done\nBlocked by: None"
      ),
    ];

    const selected = selectFirstReadyTicket(tickets);
    assert.equal(selected?.id, "alpha/02-second");
  });

  it("skips tickets blocked by unfinished or missing blockers and returns null if none are ready", () => {
    const tickets = [
      parseTicket(
        ".scratch/alpha/issues/01-draft.md",
        "# 01: Draft\nStatus: draft\nBlocked by: None"
      ),
      parseTicket(
        ".scratch/alpha/issues/02-blocked-by-draft.md",
        "# 02: Blocked\nStatus: ready\nBlocked by: 01"
      ),
      parseTicket(
        ".scratch/alpha/issues/03-blocked-by-missing.md",
        "# 03: Missing blocker\nStatus: ready\nBlocked by: 99"
      ),
    ];

    assert.equal(selectFirstReadyTicket(tickets), null);
  });
});

describe("setTicketStatusDone", () => {
  it("updates plain Status: ready to Status: done while preserving content", () => {
    const input = "# 03: Title\n\nStatus: ready\nBlocked by: 01\n";
    assert.equal(
      setTicketStatusDone(input),
      "# 03: Title\n\nStatus: done\nBlocked by: 01\n"
    );
  });

  it("updates bold **Status:** ready to **Status:** done", () => {
    const input = "# 03: Title\n\n**Status:** ready\n";
    assert.equal(
      setTicketStatusDone(input),
      "# 03: Title\n\n**Status:** done\n"
    );
  });

  it("throws when no Status line exists", () => {
    assert.throws(() => setTicketStatusDone("# 03: Title\n\nNo status here\n"));
  });
});

describe("findDisallowedTicketChanges", () => {
  it("flags modifications to other ticket files while allowing code and the target ticket", () => {
    const target = ".scratch/software-factory-v0/issues/03-tracer-bullet.md";
    const disallowed = findDisallowedTicketChanges(
      [
        "factory/cli.ts",
        target,
        ".scratch/software-factory-v0/issues/04-next.md",
        ".scratch/other-spec/issues/01-unrelated.md",
      ],
      target
    );

    assert.deepEqual(disallowed, [
      ".scratch/software-factory-v0/issues/04-next.md",
      ".scratch/other-spec/issues/01-unrelated.md",
    ]);
  });
});
