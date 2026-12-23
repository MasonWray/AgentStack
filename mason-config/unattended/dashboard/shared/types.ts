// What the server sends the page. Times are milliseconds since 1970.

export const COORDINATOR = "coordinator";

export interface UsageReading {
  usedPercent: number;
  resetsAt: number;
  limitReached: boolean;
  /** Null when neither the reading nor anything before it carries a time. */
  takenAt: number | null;
}

/** The newest reading of each of the account's limits, or null if the logs hold none. */
export interface Usage {
  fiveHour: UsageReading | null;
  sevenDay: UsageReading | null;
}

export type WorkerStatus = "working" | "finished" | "failed" | "stopped";

/** The coordinator, or one agent. */
export interface Worker {
  /** COORDINATOR, or the id of the tool call that started the agent. */
  id: string;
  name: string;
  startedBy: string | null;
  startedAt: number | null;
  endedAt: number | null;
  status: WorkerStatus;
  steps: number;
  latest: { text: string; at: number | null; inProgress: boolean } | null;
  /** [minutes since 1970, steps in that minute], oldest first. */
  activity: [minute: number, steps: number][];
}

export interface FeedItem {
  seq: number;
  at: number | null;
  who: string;
  kind: "said" | "did" | "failed";
  text: string;
}

export type ShiftOutcome =
  | { kind: "running" }
  | { kind: "finished"; at: number; commits: number; blocked: number }
  | { kind: "stoppedEarly"; at: number; commits: number; reason: string }
  /** The whole run was stopped, or cut off, partway through the shift. */
  | { kind: "interrupted"; at: number | null };

export interface ShiftSummary {
  number: number;
  startedAt: number;
  outcome: ShiftOutcome;
}

export type Phase =
  | { kind: "notStarted" }
  | { kind: "running"; shift: number }
  | { kind: "betweenShifts"; retryAt: number | null }
  | { kind: "over"; at: number; reason: string | null };

export interface SupervisorEntry {
  at: number;
  text: string;
  stoppedEarly: boolean;
}

export interface ShiftView {
  number: number;
  wrapUpAt: number | null;
  forcedStopAt: number | null;
  lastActivityAt: number | null;
  /** The coordinator first, then agents in the order they started. */
  workers: Worker[];
  /** Newest first. */
  feed: FeedItem[];
  /** How many steps match the request, including those not in `feed`. */
  feedTotal: number;
}

export interface Note {
  text: string;
  updatedAt: number;
}

export interface Snapshot {
  run: { name: string; folder: string };
  now: number;
  phase: Phase;
  stopRequested: boolean;
  /** Newest first. */
  shifts: ShiftSummary[];
  /** Newest first. */
  supervisorLog: SupervisorEntry[];
  usage: Usage;
  notes: { status: Note | null; report: Note | null };
  /** Null until the first shift starts. */
  shift: ShiftView | null;
}
