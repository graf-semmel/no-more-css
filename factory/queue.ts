import type { ClosedPullRequest, OpenPullRequest } from "./github.ts";
import type { LiveRunStatus } from "./observability.ts";
import { findUnignoredClosedUnmergedPullRequests } from "./state.ts";
import type { TicketState, TicketStateNote } from "./state.ts";
import { blockerKey, compareTickets } from "./tickets.ts";
import type { Ticket, TicketBlocker } from "./tickets.ts";

export type DerivedTicketState = TicketState;
export type { TicketStateNote };

export interface ActiveRunInfo {
  runId: string;
  pid: number;
  ticketId: string | null;
  startedAt: string;
}

export interface UnresolvedBlocker {
  spec: string;
  number: number;
  ticketId: string | null;
  state: DerivedTicketState | "missing";
}

export interface QueueEntry {
  ticket: Ticket;
  state: DerivedTicketState;
  runnable: boolean;
  pullRequest: OpenPullRequest | null;
  closedPullRequests: ClosedPullRequest[];
  unresolvedBlockers: UnresolvedBlocker[];
  reason: string | null;
  logPath: string | null;
}

export interface EvaluateQueueInput {
  tickets: readonly Ticket[];
  openPullRequests: readonly OpenPullRequest[];
  closedPullRequests?: readonly ClosedPullRequest[];
  ignoredClosedPrs?: Readonly<Record<string, readonly number[]>>;
  activeRun: ActiveRunInfo | null;
  localNotes: Readonly<Record<string, TicketStateNote>>;
}

export interface FormatFactoryStatusInput {
  entries: readonly QueueEntry[];
  activeRun: ActiveRunInfo | null;
  liveStatus: LiveRunStatus | null;
}

const STATE_LABEL_WIDTH = 19;

function formatBlockerRef(blocker: TicketBlocker): string {
  return `${blocker.spec}/${String(blocker.number).padStart(2, "0")}`;
}

interface UnresolvedBlockerTarget {
  blocker: TicketBlocker;
  target: Ticket | null;
}

function findUnresolvedDurableBlockers(
  ticket: Ticket,
  ticketByKey: ReadonlyMap<string, Ticket>
): UnresolvedBlockerTarget[] {
  if (ticket.status === "done") {
    return [];
  }
  const unresolved: UnresolvedBlockerTarget[] = [];
  for (const blocker of ticket.blockedBy) {
    const target = ticketByKey.get(blockerKey(blocker.spec, blocker.number));
    if (!target || target.status !== "done") {
      unresolved.push({ blocker, target: target ?? null });
    }
  }
  return unresolved;
}

function deriveTicketState(
  ticket: Ticket,
  hasUnresolvedBlockers: boolean,
  hasUnignoredClosedPr: boolean,
  openPrByBranch: ReadonlyMap<string, OpenPullRequest>,
  activeRun: ActiveRunInfo | null,
  localNote: TicketStateNote | undefined
): DerivedTicketState {
  if (ticket.status === "done") {
    return "done";
  }
  if (ticket.status === "draft") {
    return "draft";
  }
  if (ticket.status === "unknown") {
    return "blocked";
  }
  if (activeRun?.ticketId === ticket.id) {
    return "in progress";
  }
  if (openPrByBranch.has(ticket.branch)) {
    return "in review";
  }
  if (localNote?.state === "blocked") {
    return "blocked";
  }
  if (hasUnignoredClosedPr) {
    return "blocked";
  }
  if (hasUnresolvedBlockers) {
    return "blocked";
  }
  if (localNote?.state === "waiting for quota") {
    return "waiting for quota";
  }
  return "ready";
}

function formatClosedPrReason(
  closedPullRequests: readonly ClosedPullRequest[]
): string {
  const latest = closedPullRequests[0];
  if (closedPullRequests.length === 1) {
    return `PR #${latest.number} closed unmerged: ${latest.url}`;
  }
  const numbers = closedPullRequests.map((pr) => `#${pr.number}`).join(", ");
  return `PRs ${numbers} closed unmerged (latest: ${latest.url})`;
}

function formatBlockerSummary(blockers: readonly UnresolvedBlocker[]): string {
  const parts = blockers.map((blocker) => {
    const label = blocker.ticketId ?? formatBlockerRef(blocker);
    return `${label} (${blocker.state})`;
  });
  return `Waiting on ${parts.join(", ")}`;
}

export function evaluateQueue(input: EvaluateQueueInput): QueueEntry[] {
  const orderedTickets = [...input.tickets].sort(compareTickets);
  const ticketByKey = new Map<string, Ticket>();
  for (const ticket of orderedTickets) {
    ticketByKey.set(blockerKey(ticket.spec, ticket.number), ticket);
  }

  const openPrByBranch = new Map<string, OpenPullRequest>();
  for (const pr of input.openPullRequests) {
    if (!openPrByBranch.has(pr.headRefName)) {
      openPrByBranch.set(pr.headRefName, pr);
    }
  }

  const closedPullRequests = input.closedPullRequests ?? [];
  const ignoredClosedPrs = input.ignoredClosedPrs ?? {};

  const unresolvedTargetsByTicketId = new Map<
    string,
    UnresolvedBlockerTarget[]
  >();
  const closedPrsByTicketId = new Map<string, ClosedPullRequest[]>();
  const stateByTicketId = new Map<string, DerivedTicketState>();
  for (const ticket of orderedTickets) {
    const unresolvedTargets = findUnresolvedDurableBlockers(
      ticket,
      ticketByKey
    );
    unresolvedTargetsByTicketId.set(ticket.id, unresolvedTargets);
    const unignoredClosedPrs = findUnignoredClosedUnmergedPullRequests(
      ticket.branch,
      ticket.id,
      closedPullRequests,
      ignoredClosedPrs
    );
    closedPrsByTicketId.set(ticket.id, unignoredClosedPrs);
    const note = input.localNotes[ticket.id];
    const state = deriveTicketState(
      ticket,
      unresolvedTargets.length > 0,
      unignoredClosedPrs.length > 0,
      openPrByBranch,
      input.activeRun,
      note
    );
    stateByTicketId.set(ticket.id, state);
  }

  return orderedTickets.map((ticket) => {
    const state = stateByTicketId.get(ticket.id) ?? "blocked";
    const pullRequest = openPrByBranch.get(ticket.branch) ?? null;
    const unignoredClosedPrs = closedPrsByTicketId.get(ticket.id) ?? [];
    const note = input.localNotes[ticket.id];

    const unresolvedTargets = unresolvedTargetsByTicketId.get(ticket.id) ?? [];
    const unresolvedBlockers: UnresolvedBlocker[] = unresolvedTargets.map(
      ({ blocker, target }) => ({
        spec: blocker.spec,
        number: blocker.number,
        ticketId: target ? target.id : null,
        state: target
          ? (stateByTicketId.get(target.id) ?? "blocked")
          : "missing",
      })
    );

    let reason: string | null = null;
    let logPath: string | null = null;
    if (ticket.status === "unknown") {
      reason = "Unknown Status value in ticket file";
    } else if (state === "blocked" && note?.state === "blocked") {
      reason = note.reason ?? "Blocked locally";
      logPath = note.logPath ?? null;
    } else if (state === "blocked" && unignoredClosedPrs.length > 0) {
      reason = formatClosedPrReason(unignoredClosedPrs);
    } else if (state === "blocked" && unresolvedBlockers.length > 0) {
      reason = formatBlockerSummary(unresolvedBlockers);
    } else if (state === "waiting for quota") {
      reason = note?.reason ?? "Quota exhausted; will retry on next start";
      logPath = note?.logPath ?? null;
    }

    const runnable = state === "ready" || state === "waiting for quota";

    return {
      ticket,
      state,
      runnable,
      pullRequest,
      closedPullRequests: unignoredClosedPrs,
      unresolvedBlockers,
      reason,
      logPath,
    };
  });
}

export function selectNextRunnableTicket(
  entries: readonly QueueEntry[]
): QueueEntry | null {
  for (const entry of entries) {
    if (entry.runnable) {
      return entry;
    }
  }
  return null;
}

function formatActivityLine(liveStatus: LiveRunStatus): string {
  if (!liveStatus.activity) {
    return "none";
  }
  const stepPrefix =
    liveStatus.activity.stepIndex !== null
      ? `[step ${liveStatus.activity.stepIndex}] `
      : "";
  return `${stepPrefix}${liveStatus.activity.summary} (updated ${liveStatus.activity.updatedAt})`;
}

export function formatFactoryStatus(input: FormatFactoryStatusInput): string {
  const lines: string[] = [];
  const { entries, activeRun, liveStatus } = input;

  if (activeRun) {
    const hasMatchingLiveStatus =
      liveStatus !== null &&
      liveStatus.pid === activeRun.pid &&
      liveStatus.runId === activeRun.runId &&
      liveStatus.finishedAt === null;

    lines.push(`Active run: ${activeRun.runId} (PID ${activeRun.pid})`);
    if (hasMatchingLiveStatus) {
      lines.push(`  Ticket:   ${liveStatus.ticketId}`);
      lines.push(`  Phase:    ${liveStatus.phase}`);
      lines.push(`  Model:    ${liveStatus.model}`);
      lines.push(`  Activity: ${formatActivityLine(liveStatus)}`);
      lines.push(`  Logs:     ${liveStatus.stdoutLogPath}`);
    } else {
      lines.push(`  Ticket:   ${activeRun.ticketId ?? "(scanning queue)"}`);
      lines.push(`  Started:  ${activeRun.startedAt}`);
    }
  } else {
    lines.push("Active run: none");
    if (liveStatus) {
      lines.push(
        `Last run:   ${liveStatus.runId} — ${liveStatus.phase} (${liveStatus.ticketId})`
      );
      lines.push(`  Activity: ${formatActivityLine(liveStatus)}`);
      if (liveStatus.pullRequestUrl) {
        lines.push(`  PR:       ${liveStatus.pullRequestUrl}`);
      }
      if (liveStatus.error) {
        lines.push(`  Error:    ${liveStatus.error}`);
      }
      lines.push(`  Logs:     ${liveStatus.stdoutLogPath}`);
    } else {
      lines.push("Activity:   none");
    }
  }

  lines.push("");
  const countLabel =
    entries.length === 1 ? "1 ticket" : `${entries.length} tickets`;
  lines.push(`Queue (${countLabel}):`);

  if (entries.length === 0) {
    lines.push("  (no tickets found on origin/main)");
    return lines.join("\n");
  }

  for (const entry of entries) {
    const stateBadge = `[${entry.state}]`.padEnd(STATE_LABEL_WIDTH, " ");
    const details: string[] = [];
    if (entry.pullRequest) {
      details.push(`PR #${entry.pullRequest.number}: ${entry.pullRequest.url}`);
    }
    if (entry.reason) {
      details.push(entry.reason);
    }
    if (entry.logPath) {
      details.push(`log: ${entry.logPath}`);
    }
    if (
      entry.state === "draft" &&
      entry.ticket.blockedBy.length > 0 &&
      entry.unresolvedBlockers.length > 0
    ) {
      details.push(
        `blocked by ${entry.ticket.blockedBy.map(formatBlockerRef).join(", ")}`
      );
    }

    const suffix = details.length > 0 ? ` (${details.join("; ")})` : "";
    lines.push(
      `  ${stateBadge} ${entry.ticket.id} — ${entry.ticket.title}${suffix}`
    );
  }

  return lines.join("\n");
}
