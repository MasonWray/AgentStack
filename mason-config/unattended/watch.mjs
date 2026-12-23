#!/usr/bin/env node
// Show what an unattended run is doing, live, in plain lines. It only reads the
// run's logs, so opening and closing it never affects the run.
//
// Usage: node watch.mjs [run folder]     (default: the newest run in C:\runs)
import { closeSync, existsSync, openSync, readdirSync, readFileSync, readSync, statSync } from "node:fs";
import { join } from "node:path";

const HISTORY = 25;
const ROOT = "C:/runs";
const fail = (message) => { console.error(message); process.exit(1); };

function newestRun() {
  const runs = (existsSync(ROOT) ? readdirSync(ROOT) : []).map((name) => join(ROOT, name)).filter((run) => existsSync(join(run, "logs")));
  if (!runs.length) fail(`No runs in ${ROOT}. Give the run's folder: node watch.mjs <folder>`);
  return runs.sort((a, b) => statSync(join(b, "logs")).mtimeMs - statSync(join(a, "logs")).mtimeMs)[0];
}

const run = process.argv[2] ?? newestRun();
const logs = join(run, "logs");
if (!existsSync(logs)) fail(`${run} isn't a run folder.`);

const paint = (code, text) => (process.stdout.isTTY ? `\x1b[${code}m${text}\x1b[0m` : text);
const oneLine = (text, limit) => {
  const flat = String(text ?? "").replace(/\s+/g, " ").trim();
  return flat.length > limit ? `${flat.slice(0, limit - 3)}...` : flat;
};
const fileName = (path) => String(path ?? "").split(/[\\/]/).slice(-2).join("/");

function describe(name, input) {
  switch (name) {
    case "Read": return `reads ${fileName(input.file_path)}`;
    case "Edit": return `edits ${fileName(input.file_path)}`;
    case "Write": return `writes ${fileName(input.file_path)}`;
    case "Grep": case "Glob": return `searches for ${oneLine(input.pattern, 80)}`;
    case "Agent": return `starts an agent: ${input.description}`;
    case "Skill": return `uses the ${input.skill} skill`;
    case "Bash": case "PowerShell": return `runs: ${oneLine(input.description ?? input.command, 140)}`;
    default: return `uses ${name}`;
  }
}

const agents = new Map(); // the id of the call that started an agent -> its description

function lines(event) {
  const who = event.parent_tool_use_id
    ? paint(36, `[${agents.get(event.parent_tool_use_id) ?? "agent"}]`)
    : paint(33, "[coordinator]");
  if (event.type === "assistant") {
    return event.message.content.flatMap((part) => {
      if (part.type === "text" && part.text.trim()) return [`${who} ${oneLine(part.text, 600)}`];
      if (part.type !== "tool_use") return [];
      if (part.name === "Agent") agents.set(part.id, part.input.description);
      return [`${who} ${paint(90, describe(part.name, part.input))}`];
    });
  }
  if (event.type === "user" && Array.isArray(event.message?.content)) {
    return event.message.content.filter((part) => part.is_error).map((part) => {
      const text = Array.isArray(part.content) ? part.content.map((c) => c.text ?? "").join(" ") : part.content;
      return `${who} ${paint(90, `(that step didn't work: ${oneLine(text, 100)})`)}`;
    });
  }
  return [];
}

const newestShift = () => readdirSync(logs).filter((name) => /^shift-\d+\.jsonl$/.test(name)).sort().at(-1);

let file, offset, rest;
function readNew() {
  const size = statSync(join(logs, file)).size;
  if (size <= offset) return [];
  const buffer = Buffer.alloc(size - offset);
  const handle = openSync(join(logs, file), "r");
  const count = readSync(handle, buffer, 0, buffer.length, offset);
  closeSync(handle);
  offset += count;
  // Keep bytes after the last line break, which may be half an event or half a character.
  const data = Buffer.concat([rest, buffer.subarray(0, count)]);
  const end = data.lastIndexOf(10) + 1;
  rest = data.subarray(end);
  return data.subarray(0, end).toString("utf8").split("\n").flatMap((line) => {
    try { return lines(JSON.parse(line)); } catch { return []; }
  });
}

const supervisorLog = join(logs, "supervisor.log");
const SETTLED = 3000;
let supervisor = { changed: 0, lines: [] };
// A run started with an older run.ps1 can end if something reads its log while it adds a line. So check
// the file's time, which doesn't open it, and read it only once it has been left alone for a few seconds.
function supervisorLines() {
  const changed = existsSync(supervisorLog) ? statSync(supervisorLog).mtimeMs : 0;
  if (changed !== supervisor.changed && Date.now() - changed >= SETTLED) {
    supervisor = { changed, lines: readFileSync(supervisorLog, "utf8").replace(/^\uFEFF/, "").split(/\r?\n/).filter(Boolean) };
  }
  return supervisor.lines;
}
// Red is kept for a whole shift failing. Agents recover from single failed steps by themselves.
const showSupervisor = (line) => {
  console.log(paint(line.includes("stopped early") ? 31 : 32, line));
  if (!line.endsWith("Run stopped.")) return;
  const last = supervisorLines().filter((l) => / Shift \d+ (finished|stopped early)/.test(l)).at(-1);
  const ok = last?.includes("finished");
  console.log(paint(ok ? 32 : 31, `\nThis run is over, and its last shift ${ok ? "finished normally" : "did not finish"}. Nothing is running now.`));
  console.log(`What it did: ${join(run, "game", ".run", "REPORT.md")}\nPress Ctrl+C to close.`);
};
const clock = () => paint(90, new Date().toTimeString().slice(0, 8));

console.log(`Watching ${run}. Press Ctrl+C to stop watching. The run carries on.\n`);
let seen;

function tick(first) {
  const latest = newestShift();
  if (latest && latest !== file) {
    if (file) for (const line of readNew()) console.log(clock(), line);
    [file, offset, rest] = [latest, 0, Buffer.alloc(0)];
    agents.clear();
    console.log(paint(1, `\n--- ${latest.replace(".jsonl", "").replace("-", " ")} ---`));
  }
  if (file) {
    const found = readNew();
    if (first && found.length > HISTORY) console.log(paint(90, `(${found.length - HISTORY} earlier steps not shown)`));
    for (const line of first ? found.slice(-HISTORY) : found) console.log(first ? line : `${clock()} ${line}`);
  }
  const now = supervisorLines();
  if (now.length) seen ??= Math.max(0, now.length - 3);
  for (const line of now.slice(seen)) showSupervisor(line);
  if (now.length) seen = now.length;
}

tick(true);
setInterval(() => {
  try { tick(false); } catch (error) { if (error.code !== "EBUSY") throw error; }
}, 1000);
