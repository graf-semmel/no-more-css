import fs from "node:fs/promises";
import path from "node:path";
import type { ClosedPullRequest } from "./github.ts";
import type { Ticket } from "./tickets.ts";

export type TicketState =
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

export interface FactoryLocalState {
  notes: Record<string, TicketStateNote>;
  ignoredClosedPrs: Record<string, number[]>;
}

export interface NoteDetails {
  reason: string;
  logPath?: string;
  updatedAt?: string;
}

export const NOTES_FILENAME = "notes.json";
export const IGNORED_PRS_FILENAME = "ignored-prs.json";

export const ALLOWED_TICKET_STATE_TRANSITIONS: Readonly<
  Record<TicketState, readonly TicketState[]>
> = {
  draft: ["ready"],
  ready: ["in progress", "blocked"],
  "in progress": ["in review", "blocked", "waiting for quota"],
  "in review": ["done", "blocked"],
  blocked: ["ready"],
  "waiting for quota": ["in progress", "ready", "blocked"],
  done: [],
};

let tempFileCounter = 0;

export function isAllowedTicketStateTransition(
  from: TicketState,
  to: TicketState
): boolean {
  return ALLOWED_TICKET_STATE_TRANSITIONS[from].includes(to);
}

export function assertAllowedTicketStateTransition(
  from: TicketState,
  to: TicketState
): void {
  if (!isAllowedTicketStateTransition(from, to)) {
    throw new Error(
      `Invalid ticket state transition: "${from}" -> "${to}" is not allowed.`
    );
  }
}

export function createEmptyFactoryState(): FactoryLocalState {
  return {
    notes: {},
    ignoredClosedPrs: {},
  };
}

function normalizePrNumbers(prNumbers: readonly number[]): number[] {
  const unique = new Set<number>();
  for (const num of prNumbers) {
    if (Number.isInteger(num) && num > 0) {
      unique.add(num);
    }
  }
  return [...unique].sort((a, b) => a - b);
}

function buildNote(
  state: "blocked" | "waiting for quota",
  details: NoteDetails
): TicketStateNote {
  const note: TicketStateNote = {
    state,
    reason: details.reason,
    updatedAt: details.updatedAt ?? new Date().toISOString(),
  };
  if (details.logPath) {
    note.logPath = details.logPath;
  }
  return note;
}

export function recordBlockedNote(
  state: FactoryLocalState,
  ticketId: string,
  details: NoteDetails
): FactoryLocalState {
  return {
    notes: {
      ...state.notes,
      [ticketId]: buildNote("blocked", details),
    },
    ignoredClosedPrs: { ...state.ignoredClosedPrs },
  };
}

export function recordWaitingForQuotaNote(
  state: FactoryLocalState,
  ticketId: string,
  details: NoteDetails
): FactoryLocalState {
  return {
    notes: {
      ...state.notes,
      [ticketId]: buildNote("waiting for quota", details),
    },
    ignoredClosedPrs: { ...state.ignoredClosedPrs },
  };
}

export function clearWaitingForQuotaNote(
  state: FactoryLocalState,
  ticketId: string
): FactoryLocalState {
  const existing = state.notes[ticketId];
  if (!existing || existing.state !== "waiting for quota") {
    return {
      notes: { ...state.notes },
      ignoredClosedPrs: { ...state.ignoredClosedPrs },
    };
  }

  const nextNotes = { ...state.notes };
  delete nextNotes[ticketId];
  return {
    notes: nextNotes,
    ignoredClosedPrs: { ...state.ignoredClosedPrs },
  };
}

export function applyUnblockToState(
  state: FactoryLocalState,
  ticketId: string,
  closedPrNumbersToIgnore: readonly number[]
): FactoryLocalState {
  const nextNotes = { ...state.notes };
  delete nextNotes[ticketId];

  const existingIgnored = state.ignoredClosedPrs[ticketId] ?? [];
  const mergedIgnored = normalizePrNumbers([
    ...existingIgnored,
    ...closedPrNumbersToIgnore,
  ]);
  const nextIgnored = { ...state.ignoredClosedPrs };
  if (mergedIgnored.length > 0) {
    nextIgnored[ticketId] = mergedIgnored;
  }

  return {
    notes: nextNotes,
    ignoredClosedPrs: nextIgnored,
  };
}

export function filterClosedUnmergedPullRequests(
  pullRequests: readonly ClosedPullRequest[]
): ClosedPullRequest[] {
  return pullRequests.filter((pr) => pr.mergedAt === null);
}

export function findUnignoredClosedUnmergedPullRequests(
  branchName: string,
  ticketId: string,
  closedPullRequests: readonly ClosedPullRequest[],
  ignoredClosedPrs: Readonly<Record<string, readonly number[]>>
): ClosedPullRequest[] {
  const ignoredSet = new Set(ignoredClosedPrs[ticketId] ?? []);
  return filterClosedUnmergedPullRequests(closedPullRequests)
    .filter((pr) => pr.headRefName === branchName && !ignoredSet.has(pr.number))
    .sort((a, b) => b.number - a.number);
}

function normalizeSelector(selector: string): string {
  return selector.trim().replace(/\\/g, "/").replace(/^\.\//, "");
}

export function resolveTicketSelector(
  tickets: readonly Ticket[],
  selector: string
): Ticket {
  const normalized = normalizeSelector(selector);
  if (!normalized) {
    throw new Error("Ticket selector must not be empty.");
  }

  const exactMatch = tickets.find(
    (ticket) => ticket.id === normalized || ticket.path === normalized
  );
  if (exactMatch) {
    return exactMatch;
  }

  const byFilename = tickets.filter(
    (ticket) =>
      ticket.filename === normalized ||
      ticket.filename.replace(/\.md$/i, "") === normalized
  );
  if (byFilename.length === 1) {
    return byFilename[0];
  }
  if (byFilename.length > 1) {
    throw new Error(
      `Ambiguous ticket selector "${selector}". Matches: ${byFilename
        .map((ticket) => ticket.id)
        .join(", ")}`
    );
  }

  const specNumberMatch = normalized.match(/^([^/]+)\/(\d+)$/);
  if (specNumberMatch) {
    const targetSpec = specNumberMatch[1];
    const targetNumber = Number.parseInt(specNumberMatch[2], 10);
    const bySpecNumber = tickets.filter(
      (ticket) => ticket.spec === targetSpec && ticket.number === targetNumber
    );
    if (bySpecNumber.length === 1) {
      return bySpecNumber[0];
    }
    if (bySpecNumber.length > 1) {
      throw new Error(
        `Ambiguous ticket selector "${selector}". Matches: ${bySpecNumber
          .map((ticket) => ticket.id)
          .join(", ")}`
      );
    }
  }

  const numericMatch = normalized.match(/^#?(\d+)$/);
  if (numericMatch) {
    const targetNumber = Number.parseInt(numericMatch[1], 10);
    const byNumber = tickets.filter((ticket) => ticket.number === targetNumber);
    if (byNumber.length === 1) {
      return byNumber[0];
    }
    if (byNumber.length > 1) {
      throw new Error(
        `Ambiguous ticket selector "${selector}". Matches: ${byNumber
          .map((ticket) => ticket.id)
          .join(", ")}`
      );
    }
  }

  throw new Error(`No ticket found matching "${selector}" on origin/main.`);
}

async function writeJsonAtomic(
  targetPath: string,
  data: unknown
): Promise<void> {
  await fs.mkdir(path.dirname(targetPath), { recursive: true });
  tempFileCounter += 1;
  const tempPath = `${targetPath}.${process.pid}.${tempFileCounter}.tmp`;
  await fs.writeFile(tempPath, JSON.stringify(data, null, 2) + "\n", "utf8");
  await fs.rename(tempPath, targetPath);
}

export async function readLocalTicketNotes(
  stateDir: string
): Promise<Record<string, TicketStateNote>> {
  const notesPath = path.join(stateDir, NOTES_FILENAME);
  try {
    const raw: unknown = JSON.parse(await fs.readFile(notesPath, "utf8"));
    if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
      return {};
    }

    const notes: Record<string, TicketStateNote> = {};
    for (const [ticketId, value] of Object.entries(raw)) {
      if (typeof value !== "object" || value === null) {
        continue;
      }
      const candidate = value as Partial<TicketStateNote>;
      if (
        candidate.state !== "blocked" &&
        candidate.state !== "waiting for quota"
      ) {
        continue;
      }
      const note: TicketStateNote = { state: candidate.state };
      if (typeof candidate.reason === "string") {
        note.reason = candidate.reason;
      }
      if (typeof candidate.logPath === "string") {
        note.logPath = candidate.logPath;
      }
      if (typeof candidate.updatedAt === "string") {
        note.updatedAt = candidate.updatedAt;
      }
      notes[ticketId] = note;
    }
    return notes;
  } catch {
    return {};
  }
}

export async function writeLocalTicketNotes(
  stateDir: string,
  notes: Readonly<Record<string, TicketStateNote>>
): Promise<void> {
  await writeJsonAtomic(path.join(stateDir, NOTES_FILENAME), notes);
}

export async function readIgnoredClosedPrs(
  stateDir: string
): Promise<Record<string, number[]>> {
  const ignoredPath = path.join(stateDir, IGNORED_PRS_FILENAME);
  try {
    const raw: unknown = JSON.parse(await fs.readFile(ignoredPath, "utf8"));
    if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
      return {};
    }

    const ignored: Record<string, number[]> = {};
    for (const [ticketId, value] of Object.entries(raw)) {
      if (!Array.isArray(value)) {
        continue;
      }
      const numbers = normalizePrNumbers(
        value.filter((item): item is number => typeof item === "number")
      );
      if (numbers.length > 0) {
        ignored[ticketId] = numbers;
      }
    }
    return ignored;
  } catch {
    return {};
  }
}

export async function writeIgnoredClosedPrs(
  stateDir: string,
  ignoredClosedPrs: Readonly<Record<string, readonly number[]>>
): Promise<void> {
  const normalized: Record<string, number[]> = {};
  for (const [ticketId, numbers] of Object.entries(ignoredClosedPrs)) {
    const clean = normalizePrNumbers(numbers);
    if (clean.length > 0) {
      normalized[ticketId] = clean;
    }
  }
  await writeJsonAtomic(path.join(stateDir, IGNORED_PRS_FILENAME), normalized);
}

export async function readFactoryState(
  stateDir: string
): Promise<FactoryLocalState> {
  const [notes, ignoredClosedPrs] = await Promise.all([
    readLocalTicketNotes(stateDir),
    readIgnoredClosedPrs(stateDir),
  ]);
  return { notes, ignoredClosedPrs };
}

export async function writeFactoryState(
  stateDir: string,
  state: FactoryLocalState
): Promise<void> {
  await Promise.all([
    writeLocalTicketNotes(stateDir, state.notes),
    writeIgnoredClosedPrs(stateDir, state.ignoredClosedPrs),
  ]);
}

export async function saveBlockedTicketNote(
  stateDir: string,
  ticketId: string,
  details: NoteDetails
): Promise<FactoryLocalState> {
  const current = await readFactoryState(stateDir);
  const next = recordBlockedNote(current, ticketId, details);
  await writeLocalTicketNotes(stateDir, next.notes);
  return next;
}

export async function saveWaitingForQuotaNote(
  stateDir: string,
  ticketId: string,
  details: NoteDetails
): Promise<FactoryLocalState> {
  const current = await readFactoryState(stateDir);
  const next = recordWaitingForQuotaNote(current, ticketId, details);
  await writeLocalTicketNotes(stateDir, next.notes);
  return next;
}

export async function clearWaitingForQuotaTicketNote(
  stateDir: string,
  ticketId: string
): Promise<FactoryLocalState> {
  const current = await readFactoryState(stateDir);
  if (current.notes[ticketId]?.state !== "waiting for quota") {
    return current;
  }
  const next = clearWaitingForQuotaNote(current, ticketId);
  await writeLocalTicketNotes(stateDir, next.notes);
  return next;
}

export async function saveUnblockedTicketState(
  stateDir: string,
  ticketId: string,
  closedPrNumbersToIgnore: readonly number[]
): Promise<FactoryLocalState> {
  const current = await readFactoryState(stateDir);
  const next = applyUnblockToState(current, ticketId, closedPrNumbersToIgnore);
  await writeFactoryState(stateDir, next);
  return next;
}
