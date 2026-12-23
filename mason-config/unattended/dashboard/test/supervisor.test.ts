import { expect, test } from "bun:test";
import { parseShiftTimes, parseSupervisorLog } from "../server/supervisor.ts";

const local = (clock: string) => new Date(`2026-01-31T${clock}`).getTime();
const log = (...lines: string[]) => lines.map((line) => (/^\d\d:/.test(line) ? `2026-01-31 ${line}` : line)).join("\r\n") + "\r\n";
const START = "10:00:00  Run started with some-model at high effort. To stop after a shift, create C:\\runs\\x\\STOP";

test("an empty log is a run that hasn't started", () => {
  expect(parseSupervisorLog("")).toEqual({ phase: { kind: "notStarted" }, shifts: [], entries: [] });
});

test("a finished shift followed by a running one", () => {
  const { phase, shifts } = parseSupervisorLog(
    log(START, "10:00:01  Shift 1 started.", "13:00:00  Shift 1 finished: 4 commit(s), 2 blocked action(s).", "13:00:01  Shift 2 started."),
  );
  expect(phase).toEqual({ kind: "running", shift: 2 });
  expect(shifts).toEqual([
    { number: 1, startedAt: local("10:00:01"), outcome: { kind: "finished", at: local("13:00:00"), commits: 4, blocked: 2 } },
    { number: 2, startedAt: local("13:00:01"), outcome: { kind: "running" } },
  ]);
});

test("a shift that stopped early keeps its reason, even over several lines", () => {
  const { phase, shifts, entries } = parseSupervisorLog(
    log(START, "10:00:01  Shift 1 started.", "10:30:00  Shift 1 stopped early with 1 commit(s): Something broke", "on two lines. Trying again in 5 minute(s)."),
  );
  expect(phase).toEqual({ kind: "betweenShifts", retryAt: local("10:35:00") });
  expect(shifts[0]?.outcome).toEqual({ kind: "stoppedEarly", at: local("10:30:00"), commits: 1, reason: "Something broke\non two lines." });
  expect(entries.map((entry) => entry.stoppedEarly)).toEqual([false, false, true]);
});

test("a shift stopped at the time limit counts as stopped early", () => {
  const { shifts } = parseSupervisorLog(
    log(START, "10:00:01  Shift 1 started.", "16:00:01  Shift 1 stopped early at the 6-hour limit: 3 commit(s). The next shift picks up from there."),
  );
  expect(shifts[0]?.outcome).toEqual({ kind: "stoppedEarly", at: local("16:00:01"), commits: 3, reason: "It reached the 6-hour limit." });
});

test("a run that ended says why, when the supervisor did", () => {
  const { phase } = parseSupervisorLog(
    log(START, "10:00:01  Shift 1 started.", "11:00:00  Shift 1 finished: 1 commit(s), 0 blocked action(s).", "11:00:01  The agents say the game is done.", "11:00:01  Run stopped."),
  );
  expect(phase).toEqual({ kind: "over", at: local("11:00:01"), reason: "The agents say the game is done." });
});

test("a run stopped partway, or cut off by a restart, leaves an interrupted shift", () => {
  const stopped = log(START, "10:00:01  Shift 1 started.", "10:03:00  Run stopped.");
  expect(parseSupervisorLog(stopped)).toMatchObject({
    phase: { kind: "over", reason: null },
    shifts: [{ outcome: { kind: "interrupted", at: local("10:03:00") } }],
  });
  const cutOff = log(START, "10:00:01  Shift 1 started.", "12:00:00  Run started with some-model at high effort.", "12:00:01  Shift 2 started.");
  expect(parseSupervisorLog(cutOff)).toMatchObject({
    phase: { kind: "running", shift: 2 },
    shifts: [{ outcome: { kind: "interrupted", at: null } }, { outcome: { kind: "running" } }],
  });
});

test("shift times come from the end of the prompt", () => {
  const times = "This shift started at 2026-01-31 10:00. Wrap-up time is 2026-01-31 13:00. The forced stop is at 2026-01-31 16:00.\n";
  expect(parseShiftTimes(`Do the work.\n\n${times}`)).toEqual({ wrapUpAt: local("13:00"), forcedStopAt: local("16:00") });
  expect(parseShiftTimes("Do the work.")).toBeNull();
});
