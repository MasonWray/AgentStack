import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { newestRun, Run } from "../server/run.ts";
import { createHandler, serve } from "../server/server.ts";
import type { Snapshot } from "../shared/types.ts";
import { calls, says, usage } from "./events.ts";

let root: string;
let run: string;
let get: (path: string, init?: RequestInit) => Promise<Response>;

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), "run-dashboard-"));
  run = join(root, "runs", "demo");
  mkdirSync(join(run, "logs"), { recursive: true });
  mkdirSync(join(root, "page", "assets"), { recursive: true });
  writeFileSync(join(root, "page", "index.html"), "the page");
  writeFileSync(join(root, "page", "assets", "app.js"), "the script");
  writeFileSync(join(root, "secret.txt"), "secret");

  const window = { utilization: 0.4, resetsAt: 1, status: "allowed" };
  writeFileSync(join(run, "logs", "shift-001.jsonl"), `${usage({ five_hour: window }, "10:00:00")}\n${says("One.", { time: "10:00:01" })}\n`);
  writeFileSync(
    join(run, "logs", "shift-002.jsonl"),
    `${says("Two.", { time: "13:00:00" })}\n${calls("a1", "Agent", { description: "Helper" })}\n${says("Three.", { agent: "a1" })}\n`,
  );
  const log = join(run, "logs", "supervisor.log");
  writeFileSync(log, "2026-01-31 10:00:00  Shift 1 started.\r\n2026-01-31 12:00:00  Shift 1 finished: 1 commit(s), 0 blocked action(s).\r\n2026-01-31 12:00:01  Shift 2 started.\r\n");
  utimesSync(log, new Date(0), new Date(0));

  const handle = createHandler(new Run(run), join(root, "page"));
  get = (path, init) => handle(new Request(`http://127.0.0.1:4777${path}`, init));
});
afterAll(() => rmSync(root, { recursive: true }));

const snapshot = async (query = "") => (await (await get(`/api/snapshot${query}`)).json()) as Snapshot;

test("shows the newest shift, with usage from an older one if it has none", async () => {
  const { shift, usage: found, notes } = await snapshot();
  expect(shift?.number).toBe(2);
  expect(shift?.feed.map((item) => item.text)).toEqual(["Three.", "starts an agent: Helper", "Two."]);
  expect(found).toMatchObject({ fiveHour: { usedPercent: 40 }, sevenDay: null });
  expect(notes).toEqual({ status: null, report: null });
});

test("can show another shift, one agent, or fewer steps", async () => {
  expect((await snapshot("?shift=1")).shift?.feed.map((item) => item.text)).toEqual(["One."]);
  expect((await snapshot("?who=a1")).shift).toMatchObject({ feed: [{ text: "Three." }], feedTotal: 1 });
  expect((await snapshot("?limit=1")).shift).toMatchObject({ feed: [{ text: "Three." }], feedTotal: 3 });
});

test("overlapping requests don't repeat steps", async () => {
  const all = await Promise.all(Array.from({ length: 5 }, () => snapshot()));
  expect(all.map((s) => s.shift?.feedTotal)).toEqual([3, 3, 3, 3, 3]);
});

test("serves the page and nothing else", async () => {
  expect(await (await get("/")).text()).toBe("the page");
  expect(await (await get("/assets/app.js")).text()).toBe("the script");
  for (const path of ["/../secret.txt", "/..%2fsecret.txt", "/%2e%2e/secret.txt", "/..%5csecret.txt", "/C:/runs", "/api", "/logs/supervisor.log"]) {
    expect((await get(path)).status).toBe(404);
  }
  expect((await get("/api/snapshot", { method: "POST" })).status).toBe(405);
});

test("refuses a request that came in under another site's name", async () => {
  const handle = createHandler(new Run(run), join(root, "page"));
  expect((await handle(new Request("http://evil.example:4777/api/snapshot"))).status).toBe(404);
});

test("the newest run is the one whose logs changed last", () => {
  const older = join(root, "runs", "older", "logs");
  mkdirSync(older, { recursive: true });
  mkdirSync(join(root, "runs", "not-a-run"));
  utimesSync(older, new Date(0), new Date(0));
  expect(newestRun(join(root, "runs"))).toBe(run);
  expect(newestRun(join(root, "missing"))).toBeNull();
});

test("a second dashboard gets its own port", async () => {
  const servers = [await serve(new Run(run), join(root, "page")), await serve(new Run(run), join(root, "page"))];
  try {
    expect(servers[0]?.port).not.toBe(servers[1]?.port);
    expect(servers.map((server) => server.hostname)).toEqual(["127.0.0.1", "127.0.0.1"]);
  } finally {
    await Promise.all(servers.map((server) => server.stop(true)));
  }
});
