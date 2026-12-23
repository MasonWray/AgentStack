import { describe, expect, test } from "bun:test";
import { ShiftLog } from "../server/shift-log.ts";
import { viewUsage } from "../shared/usage.ts";
import { calls, ms, result, says, taskEnds, usage } from "./events.ts";

function logOf(...lines: string[]): ShiftLog {
  const log = new ShiftLog();
  for (const line of lines) log.add(line);
  return log;
}
const worker = (log: ShiftLog, id: string) => log.workers().find((w) => w.id === id);

describe("the feed", () => {
  test("says who did what, in plain words", () => {
    const log = logOf(
      says("Starting the shift.", { time: "10:00:00" }),
      calls("a1", "Agent", { description: "Draw the map" }, { time: "10:01:00" }),
      calls("t1", "Read", { file_path: "C:\\work\\src\\map.cs" }, { time: "10:02:00", agent: "a1" }),
      calls("t2", "Bash", { command: "dotnet  test\n --all" }, { time: "10:03:00", agent: "a1" }),
      result("t2", { time: "10:04:00", agent: "a1", error: "Exit code 1" }),
    );
    expect(log.feed.map(({ who, kind, text }) => [who, kind, text])).toEqual([
      ["coordinator", "said", "Starting the shift."],
      ["coordinator", "did", "starts an agent: Draw the map"],
      ["a1", "did", "reads src/map.cs"],
      ["a1", "did", "runs: dotnet test --all"],
      ["a1", "failed", "Exit code 1"],
    ]);
    expect(log.feed[0]?.at).toBe(ms("10:00:00"));
  });

  test("skips broken lines and events it doesn't know", () => {
    const log = logOf('{"type":"assist', "null", "[]", '{"type":"assistant"}', '{"type":"new"}', says("Still here."));
    expect(log.feed.map((item) => item.text)).toEqual(["Still here."]);
  });
});

describe("agents", () => {
  const started = [
    calls("a1", "Agent", { description: "Draw the map" }, { time: "10:00:00" }),
    calls("t1", "Bash", { description: "Run the tests" }, { time: "10:01:00", agent: "a1" }),
  ];

  test("show their latest step, and whether it is still going", () => {
    const log = logOf(...started);
    expect(worker(log, "a1")).toMatchObject({
      name: "Draw the map",
      startedBy: "coordinator",
      startedAt: ms("10:00:00"),
      status: "working",
      steps: 1,
      latest: { text: "runs: Run the tests", at: ms("10:01:00"), inProgress: true },
    });
    log.add(result("t1", { time: "10:05:00", agent: "a1" }));
    expect(worker(log, "a1")?.latest).toMatchObject({ at: ms("10:01:00"), inProgress: false });
  });

  test("finish when their task ends, not when one of their commands does", () => {
    const log = logOf(...started, taskEnds("t1", "completed", "10:02:00"));
    expect(worker(log, "a1")?.status).toBe("working");
    log.add(taskEnds("a1", "completed", "10:09:00"));
    expect(worker(log, "a1")).toMatchObject({ status: "finished", endedAt: ms("10:09:00") });
  });

  test("that never started don't count as working", () => {
    const log = logOf(started[0]!, result("a1", { time: "10:00:05", error: "Permission denied" }));
    expect(worker(log, "a1")).toMatchObject({ status: "failed", endedAt: ms("10:00:05"), steps: 0 });
  });

  test("go back to working when given more to do", () => {
    const log = logOf(...started, taskEnds("a1", "failed", "10:09:00"));
    expect(worker(log, "a1")?.status).toBe("failed");
    log.add(says("Trying it another way.", { time: "10:20:00", agent: "a1" }));
    expect(worker(log, "a1")).toMatchObject({ status: "working", endedAt: null });
  });

  test("count their steps by the minute", () => {
    const log = logOf(...started, calls("t2", "Read", {}, { time: "10:01:30", agent: "a1" }), says("Done.", { time: "10:03:00", agent: "a1" }));
    const minute = ms("10:00:00") / 60_000;
    expect(worker(log, "a1")).toMatchObject({ steps: 3, activity: [[minute + 1, 2], [minute + 3, 1]] });
  });
});

describe("usage limits", () => {
  const resetsAt = ms("12:00:00") / 1000;
  const window = (utilization: number, status = "allowed") => ({ utilization, resetsAt, status });

  test("a reading is current until its window resets", () => {
    const { usage: found } = logOf(usage({ five_hour: window(0.29), seven_day: window(0.5) }, "10:00:00"));
    const reading = { usedPercent: 29, resetsAt: ms("12:00:00"), limitReached: false, takenAt: ms("10:00:00") };
    expect(viewUsage(found.fiveHour, ms("11:59:59"))).toEqual({ kind: "current", reading });
    expect(viewUsage(found.fiveHour, ms("12:00:00"))).toEqual({ kind: "outOfDate", reading });
    expect(found.sevenDay?.usedPercent).toBe(50);
  });

  test("the newest reading wins, and reaching the limit shows", () => {
    const { usage: found } = logOf(
      usage({ five_hour: window(0.9), seven_day: window(0.5) }, "10:00:00"),
      usage({ five_hour: window(1, "rejected") }, "10:30:00"),
    );
    expect(found.fiveHour).toMatchObject({ usedPercent: 100, limitReached: true, takenAt: ms("10:30:00") });
    expect(found.sevenDay).toMatchObject({ usedPercent: 50, takenAt: ms("10:00:00") });
  });

  test("a reading with no time of its own takes the nearest earlier one", () => {
    const { usage: found } = logOf(says("Hello.", { time: "10:15:00" }), usage({ five_hour: window(0.1) }), says("Bye.", { time: "10:40:00" }));
    expect(found.fiveHour?.takenAt).toBe(ms("10:15:00"));
    expect(logOf(usage({ five_hour: window(0.1) })).usage.fiveHour?.takenAt).toBeNull();
  });

  test("no reading is reported as missing", () => {
    const { usage: found } = logOf(says("Hello."), usage({}, "10:00:00"), usage({ five_hour: { status: "allowed" } }, "10:00:00"));
    expect(found).toEqual({ fiveHour: null, sevenDay: null });
    expect(viewUsage(found.fiveHour, ms("10:00:00"))).toEqual({ kind: "missing" });
  });
});
