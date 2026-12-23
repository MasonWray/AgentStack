import type { Phase, ShiftSummary, SupervisorEntry } from "../shared/types.ts";

export interface RunHistory {
  phase: Phase;
  /** Oldest first. */
  shifts: ShiftSummary[];
  /** Oldest first. */
  entries: SupervisorEntry[];
}

/** Local time as run.ps1 writes it, such as "2026-01-31 13:40" with or without seconds. */
const localTime = (text: string) => new Date(text.replace(" ", "T")).getTime();

function parseEntries(text: string): SupervisorEntry[] {
  const entries: SupervisorEntry[] = [];
  for (const line of text.split(/\r?\n/)) {
    const [, time, message] = /^(\d{4}-\d\d-\d\d \d\d:\d\d:\d\d) {2}(.*)$/.exec(line) ?? [];
    const last = entries.at(-1);
    if (time !== undefined && message !== undefined) {
      entries.push({ at: localTime(time), text: message, stoppedEarly: /^Shift \d+ stopped early/.test(message) });
    } else if (last && line.trim()) {
      last.text += `\n${line}`; // An error message can span lines.
    }
  }
  return entries;
}

/** Reads the story of a run out of logs\supervisor.log. */
export function parseSupervisorLog(text: string): RunHistory {
  const entries = parseEntries(text);
  const shifts: ShiftSummary[] = [];
  let phase: Phase = { kind: "notStarted" };

  const interruptOpenShift = (at: number | null) => {
    const open = shifts.at(-1);
    if (open?.outcome.kind === "running") open.outcome = { kind: "interrupted", at };
  };

  for (const [index, { at, text: message }] of entries.entries()) {
    const shift = /^Shift (\d+) (started|finished|stopped early)([\s\S]*)$/.exec(message);
    if (shift) {
      const [, digits, event, detail = ""] = shift;
      const number = Number(digits);
      if (event === "started") {
        shifts.push({ number, startedAt: at, outcome: { kind: "running" } });
        phase = { kind: "running", shift: number };
        continue;
      }
      const summary = shifts.findLast((s) => s.number === number);
      const commits = Number(/(\d+) commit\(s\)/.exec(detail)?.[1] ?? 0);
      const wait = /\s*Trying again in (\d+) minute\(s\)\.\s*$/.exec(detail);
      phase = { kind: "betweenShifts", retryAt: wait ? at + Number(wait[1]) * 60_000 : null };
      if (!summary) continue;
      if (event === "finished") {
        summary.outcome = { kind: "finished", at, commits, blocked: Number(/(\d+) blocked/.exec(detail)?.[1] ?? 0) };
      } else {
        const limit = /^ at the ([\d.,]+)-hour limit/.exec(detail)?.[1];
        const reason = limit
          ? `It reached the ${limit}-hour limit.`
          : detail.slice(0, wait?.index).replace(/^ with \d+ commit\(s\): /, "").trim();
        summary.outcome = { kind: "stoppedEarly", at, commits, reason };
      }
    } else if (message.startsWith("Run started")) {
      // No "Run stopped." came first if the computer restarted.
      interruptOpenShift(null);
      phase = { kind: "betweenShifts", retryAt: null };
    } else if (message === "Run stopped.") {
      interruptOpenShift(at);
      const before = entries[index - 1]?.text;
      phase = { kind: "over", at, reason: before && !/^(Shift \d|Run |Closing )/.test(before) ? before : null };
    }
  }
  return { phase, shifts, entries };
}

export interface ShiftTimes {
  wrapUpAt: number;
  forcedStopAt: number;
}

/** Reads the times run.ps1 adds to the end of each shift's prompt. */
export function parseShiftTimes(prompt: string): ShiftTimes | null {
  const time = String.raw`(\d{4}-\d\d-\d\d \d\d:\d\d)`;
  const found = new RegExp(`Wrap-up time is ${time}\\. The forced stop is at ${time}\\.\\s*$`).exec(prompt);
  if (!found?.[1] || !found[2]) return null;
  return { wrapUpAt: localTime(found[1]), forcedStopAt: localTime(found[2]) };
}
