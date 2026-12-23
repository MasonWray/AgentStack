import { expect, test } from "bun:test";
import type { Phase, ShiftOutcome, Snapshot } from "../shared/types.ts";
import { headline } from "../src/headline.ts";

const MINUTE = 60_000;
const NOW = new Date("2026-01-31T12:00:00").getTime();

function snapshot(phase: Phase, outcome: ShiftOutcome, more: Partial<Snapshot> = {}): Snapshot {
  return {
    run: { name: "demo", folder: "demo" },
    now: NOW,
    phase,
    stopRequested: false,
    shifts: [{ number: 1, startedAt: NOW - 90 * MINUTE, outcome }],
    supervisorLog: [{ at: NOW - MINUTE, text: "", stoppedEarly: false }],
    usage: { fiveHour: null, sevenDay: null },
    notes: { status: null, report: null },
    shift: { number: 1, wrapUpAt: null, forcedStopAt: null, lastActivityAt: NOW, workers: [], feed: [], feedTotal: 0 },
    ...more,
  };
}
const early: ShiftOutcome = { kind: "stoppedEarly", at: NOW - MINUTE, commits: 0, reason: "" };
const words = (s: Snapshot) => headline(s).details.join(" ");

test("only a shift that stopped early gets the red tone", () => {
  expect(headline(snapshot({ kind: "running", shift: 1 }, { kind: "running" })).tone).toBe("on");
  expect(headline(snapshot({ kind: "betweenShifts", retryAt: NOW + MINUTE }, early)).tone).toBe("stoppedEarly");
  expect(headline(snapshot({ kind: "over", at: NOW, reason: null }, early)).tone).toBe("stoppedEarly");
  expect(headline(snapshot({ kind: "over", at: NOW, reason: null }, { kind: "interrupted", at: NOW })).tone).toBe("over");
});

test("a stop request during a wait means there is no next try", () => {
  const waiting = snapshot({ kind: "betweenShifts", retryAt: NOW + 5 * MINUTE }, early);
  expect(words(waiting)).toContain("next try");
  expect(words({ ...waiting, stopRequested: true })).toBe("The run is about to stop.");
});

test("says when the run looks cut off", () => {
  expect(words(snapshot({ kind: "betweenShifts", retryAt: NOW - 10 * MINUTE }, early))).toContain("may have been cut off");
  const running = snapshot({ kind: "running", shift: 1 }, { kind: "running" });
  expect(words(running)).not.toContain("Nothing new");
  const silentFor = (minutes: number) => words({ ...running, shift: { ...running.shift!, lastActivityAt: NOW - minutes * MINUTE } });
  expect(silentFor(20)).toContain("Nothing new for 20 min.");
  expect(silentFor(20)).not.toContain("cut off");
  expect(silentFor(85)).toContain("may have been cut off");
});
