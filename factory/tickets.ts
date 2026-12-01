export type DurableTicketStatus = "draft" | "ready" | "done" | "unknown";

export interface TicketBlocker {
  spec: string;
  number: number;
}

export interface Ticket {
  id: string;
  spec: string;
  number: number;
  filename: string;
  path: string;
  branch: string;
  title: string;
  status: DurableTicketStatus;
  blockedBy: TicketBlocker[];
  specPath: string | null;
}

const TICKET_PATH_PATTERN = /^\.scratch\/([^/]+)\/issues\/(\d+)-([^/]+)\.md$/;
const STATUS_LINE_PATTERN = /^(\*{0,2})Status:\1[ \t]*(.+?)[ \t]*$/im;
const BLOCKED_BY_LINE_PATTERN =
  /^\*{0,2}Blocked by:\*{0,2}[ \t]*(.+?)[ \t]*$/im;
const SPEC_LINE_PATTERN = /^\*{0,2}Spec:\*{0,2}[ \t]*`?([^`\s]+)`?[ \t]*$/im;
const HEADING_PATTERN = /^#[ \t]+(.+?)[ \t]*$/m;
const NONE_BLOCKER_PATTERN = /^(?:none|n\/a|-)\b/i;

export function isTicketFilePath(filePath: string): boolean {
  return TICKET_PATH_PATTERN.test(normalizeRepoPath(filePath));
}

function normalizeRepoPath(filePath: string): string {
  return filePath.replace(/\\/g, "/").replace(/^\.\//, "");
}

function stripMarkdownEmphasis(value: string): string {
  return value
    .trim()
    .replace(/^\*{1,2}|\*{1,2}$/g, "")
    .trim();
}

function normalizeStatus(raw: string | undefined): DurableTicketStatus {
  if (!raw) {
    return "unknown";
  }
  const normalized = stripMarkdownEmphasis(raw).toLowerCase();
  if (
    normalized === "draft" ||
    normalized === "ready" ||
    normalized === "done"
  ) {
    return normalized;
  }
  return "unknown";
}

function parseBlockedBy(
  raw: string | undefined,
  defaultSpec: string
): TicketBlocker[] {
  if (!raw) {
    return [];
  }
  const cleaned = stripMarkdownEmphasis(raw);
  if (!cleaned || NONE_BLOCKER_PATTERN.test(cleaned)) {
    return [];
  }

  const blockers: TicketBlocker[] = [];
  const parts = cleaned.split(",");
  for (const part of parts) {
    const trimmed = part.trim();
    if (!trimmed || NONE_BLOCKER_PATTERN.test(trimmed)) {
      continue;
    }

    const crossSpecMatch = trimmed.match(/^([a-z0-9][a-z0-9_-]*)\/(\d+)\b/i);
    if (crossSpecMatch) {
      blockers.push({
        spec: crossSpecMatch[1],
        number: Number.parseInt(crossSpecMatch[2], 10),
      });
      continue;
    }

    const localMatch = trimmed.match(/^#?(\d+)\b/);
    if (localMatch) {
      blockers.push({
        spec: defaultSpec,
        number: Number.parseInt(localMatch[1], 10),
      });
    }
  }

  return blockers;
}

export function parseTicket(
  filePath: string,
  content: string,
  branchPrefix = "factory/"
): Ticket {
  const normalizedPath = normalizeRepoPath(filePath);
  const pathMatch = normalizedPath.match(TICKET_PATH_PATTERN);
  if (!pathMatch) {
    throw new Error(`Invalid ticket file path: ${filePath}`);
  }

  const spec = pathMatch[1];
  const numberStr = pathMatch[2];
  const slug = pathMatch[3];
  const filename = `${numberStr}-${slug}.md`;
  const id = `${spec}/${numberStr}-${slug}`;

  const headingMatch = content.match(HEADING_PATTERN);
  const statusMatch = content.match(STATUS_LINE_PATTERN);
  const blockedByMatch = content.match(BLOCKED_BY_LINE_PATTERN);
  const specMatch = content.match(SPEC_LINE_PATTERN);

  return {
    id,
    spec,
    number: Number.parseInt(numberStr, 10),
    filename,
    path: normalizedPath,
    branch: `${branchPrefix}${id}`,
    title: headingMatch ? headingMatch[1] : id,
    status: normalizeStatus(statusMatch?.[2]),
    blockedBy: parseBlockedBy(blockedByMatch?.[1], spec),
    specPath: specMatch ? specMatch[1] : null,
  };
}

export function compareTickets(a: Ticket, b: Ticket): number {
  if (a.spec !== b.spec) {
    return a.spec < b.spec ? -1 : 1;
  }
  if (a.number !== b.number) {
    return a.number - b.number;
  }
  if (a.id !== b.id) {
    return a.id < b.id ? -1 : 1;
  }
  return 0;
}

export function blockerKey(spec: string, number: number): string {
  return `${spec}#${number}`;
}

export function selectFirstReadyTicket(
  tickets: readonly Ticket[]
): Ticket | null {
  const statusByKey = new Map<string, DurableTicketStatus>();
  for (const ticket of tickets) {
    statusByKey.set(blockerKey(ticket.spec, ticket.number), ticket.status);
  }

  const ordered = [...tickets].sort(compareTickets);
  for (const ticket of ordered) {
    if (ticket.status !== "ready") {
      continue;
    }
    const allBlockersDone = ticket.blockedBy.every(
      (blocker) =>
        statusByKey.get(blockerKey(blocker.spec, blocker.number)) === "done"
    );
    if (allBlockersDone) {
      return ticket;
    }
  }

  return null;
}

export function setTicketStatusDone(content: string): string {
  if (!STATUS_LINE_PATTERN.test(content)) {
    throw new Error("Ticket markdown does not contain a Status: line");
  }
  return content.replace(STATUS_LINE_PATTERN, "$1Status:$1 done");
}

export function findDisallowedTicketChanges(
  changedFiles: readonly string[],
  targetTicketPath: string
): string[] {
  const normalizedTarget = normalizeRepoPath(targetTicketPath);
  const disallowed: string[] = [];
  for (const filePath of changedFiles) {
    const normalized = normalizeRepoPath(filePath);
    if (isTicketFilePath(normalized) && normalized !== normalizedTarget) {
      disallowed.push(normalized);
    }
  }
  return disallowed;
}
