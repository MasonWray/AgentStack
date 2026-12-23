import { afterAll, beforeAll, expect, test } from "bun:test";
import { appendFileSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { LineTail, SettledFile } from "../server/files.ts";

let folder: string;
beforeAll(() => { folder = mkdtempSync(join(tmpdir(), "run-dashboard-")); });
afterAll(() => rmSync(folder, { recursive: true }));

async function linesFrom(tail: LineTail): Promise<string[]> {
  const lines: string[] = [];
  await tail.read((line) => lines.push(line));
  return lines;
}

test("a half-written last line waits until the rest of it arrives", async () => {
  const path = join(folder, "split-line.jsonl");
  const tail = new LineTail(path);
  writeFileSync(path, "first\nsec");
  expect(await linesFrom(tail)).toEqual(["first"]);
  expect(await linesFrom(tail)).toEqual([]);
  appendFileSync(path, "ond\nthird\n");
  expect(await linesFrom(tail)).toEqual(["second", "third"]);
});

test("a character split between two reads comes out whole", async () => {
  const path = join(folder, "split-character.jsonl");
  const tail = new LineTail(path);
  const bytes = Buffer.from("naïve 🧬 cell\n");
  const middleOfEmoji = bytes.indexOf(Buffer.from("🧬")) + 2;
  writeFileSync(path, bytes.subarray(0, middleOfEmoji));
  expect(await linesFrom(tail)).toEqual([]);
  appendFileSync(path, bytes.subarray(middleOfEmoji));
  expect(await linesFrom(tail)).toEqual(["naïve 🧬 cell"]);
});

test("lines and characters that cross chunk edges come out whole", async () => {
  const path = join(folder, "chunks.jsonl");
  const lines = ["é".repeat(20), "🧬🧬🧬", "x", "a longer line than any one chunk"];
  writeFileSync(path, `${lines.join("\n")}\n`);
  for (const chunkSize of [1, 2, 3, 5, 7]) expect(await linesFrom(new LineTail(path, chunkSize))).toEqual(lines);
});

test("a log that doesn't exist yet is empty, then read from its start", async () => {
  const path = join(folder, "late.jsonl");
  const tail = new LineTail(path);
  expect(await linesFrom(tail)).toEqual([]);
  writeFileSync(path, "hello\n");
  expect(await linesFrom(tail)).toEqual(["hello"]);
});

test("a settled file is read only after it has been left alone", () => {
  const path = join(folder, "supervisor.log");
  const file = new SettledFile(path, 3000);
  expect(file.read()).toBeNull();

  const written = new Date("2026-01-31T12:00:00Z");
  writeFileSync(path, "\uFEFFone\n");
  utimesSync(path, written, written);
  expect(file.read(written.getTime() + 2999)).toBeNull();
  expect(file.read(written.getTime() + 3000)?.text).toBe("one\n");

  const later = new Date("2026-01-31T13:00:00Z");
  appendFileSync(path, "two\n");
  utimesSync(path, later, later);
  expect(file.read(later.getTime() + 1000)?.text).toBe("one\n");
  expect(file.read(later.getTime() + 3000)?.text).toBe("one\ntwo\n");
});
