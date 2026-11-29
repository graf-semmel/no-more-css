import type { OpenPullRequest } from "./github.ts";
import type { LiveRunStatus } from "./observability.ts";
import { compareTickets } from "./tickets.ts";
import type { Ticket, TicketBlocker } from "./tickets.ts";

export type DerivedTicketState =
  | "draft"
  | "ready"
  | "in progress"
  | "in review"
  | "blocked"
  | "waiting for quota"
  | "done";

export interface TicketStateNote {
  state: "blocked" | "waiting for quota";
  reason?: string;
  logPath?: string;
  updatedAt?: string;
}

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
  unresolvedBlockers: UnresolvedBlocker[];
  reason: string | null;
  logPath: string | null;
}

export interface EvaluateQueueInput {
  tickets: readonly Ticket[];
  openPullRequests: readonly OpenPullRequest[];
  activeRun: ActiveRunInfo | null;
  localNotes: Readonly<Record<string, TicketStateNote>>;
}

export interface FormatFactoryStatusInput {
  entries: readonly QueueEntry[];
  activeRun: ActiveRunInfo | null;
  liveStatus: LiveRunStatus | null;
}

const STATE_LABEL_WIDTH = 19;

function blockerKey(spec: string, number: number): string {
  return `${spec}#${number}`;
}

function formatBlockerRef(blocker: TicketBlocker): string {
  return `${blocker.spec}/${String(blocker.number).padStart(2, "0")}`;
}

function hasUnresolvedDurableBlocker(
  ticket: Ticket,
  ticketByKey: ReadonlyMap<string, Ticket>
): boolean {
  return ticket.blockedBy.some((blocker) => {
    const target = ticketByKey.get(blockerKey(blocker.spec, blocker.number));
    return !target || target.status !== "done";
  });
}

function deriveTicketState(
  ticket: Ticket,
  ticketByKey: ReadonlyMap<string, Ticket>,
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
  if (hasUnresolvedDurableBlocker(ticket, ticketByKey)) {
    return "blocked";
  }
  if (localNote?.state === "waiting for quota") {
    return "waiting for quota";
  }
  return "ready";
}

function formatBlockerSummary(blockers: readonly UnresolvedBlocker[]): string {
  const parts = blockers.map((blocker) => {
    const label =
      blocker.ticketId ??
      `${blocker.spec}/${String(blocker.number).padStart(2, "0")}`;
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

  const stateByTicketId = new Map<string, DerivedTicketState>();
  for (const ticket of orderedTickets) {
    const note = input.localNotes[ticket.id];
    const state = deriveTicketState(
      ticket,
      ticketByKey,
      openPrByBranch,
      input.activeRun,
      note
    );
    stateByTicketId.set(ticket.id, state);
  }

  return orderedTickets.map((ticket) => {
    const state = stateByTicketId.get(ticket.id) ?? "blocked";
    const pullRequest = openPrByBranch.get(ticket.branch) ?? null;
    const note = input.localNotes[ticket.id];

    const unresolvedBlockers: UnresolvedBlocker[] = [];
    if (ticket.status !== "done") {
      for (const blocker of ticket.blockedBy) {
        const target = ticketByKey.get(
          blockerKey(blocker.spec, blocker.number)
        );
        if (!target) {
          unresolvedBlockers.push({
            spec: blocker.spec,
            number: blocker.number,
            ticketId: null,
            state: "missing",
          });
        } else if (target.status !== "done") {
          unresolvedBlockers.push({
            spec: blocker.spec,
            number: blocker.number,
            ticketId: target.id,
            state: stateByTicketId.get(target.id) ?? "blocked",
          });
        }
      }
    }

    let reason: string | null = null;
    let logPath: string | null = null;
    if (ticket.status === "unknown") {
      reason = "Unknown Status value in ticket file";
    } else if (state === "blocked" && note?.state === "blocked") {
      reason = note.reason ?? "Blocked locally";
      logPath = note.logPath ?? null;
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
    lines.push(`Active run: ${activeRun.runId} (PID ${activeRun.pid})`);
    if (liveStatus && liveStatus.pid === activeRun.pid) {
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
