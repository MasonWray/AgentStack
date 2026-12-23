#!/usr/bin/env node
// Renames the Claude Code plugin from `pstack` to `agentstack` in this fork.
// Idempotent: run it again after each merge from upstream/main, since new
// upstream text can bring back `pstack:` references.
//
// Changes only what Claude Code reads:
//   - the plugin entry in .claude-plugin/marketplace.json
//   - plugins/pstack/.claude-plugin/plugin.json
//   - `pstack:<name>` skill and agent references in the Markdown under
//     plugins/pstack/{skills,agents,hooks}, except files for other runtimes
// The folder plugins/pstack, the marketplace name pstack-claude, skill names
// such as setup-pstack, and the other runtimes' files stay as upstream has them.
//
// Usage: node tools/agentstack-rename.mjs [--check]
//   --check  writes nothing; exits 1 if any file still needs the rename.

import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const OLD = "pstack";
const NEW = "agentstack";
const DISPLAY_NAME = "AgentStack (pstack port)";

const repo = join(fileURLToPath(import.meta.url), "..", "..");
const plugin = join(repo, "plugins", "pstack");
const check = process.argv.includes("--check");

// Files for runtimes other than Claude Code. Their `pstack:` text is read by
// those runtimes, not by Claude Code, so it stays.
const OTHER_RUNTIMES = [
  /^skills\/poteto-mode\/references\/[a-z]+-tools\.md$/,
  /^skills\/poteto-mode\/references\/grok\.md$/,
  /^skills\/setup-pstack\/copilot\.md$/,
  /^hooks\/.*(copilot|agy|muse|minimax|opencode|kimi|vibe).*$/,
];

// `pstack:` followed by a name or a `<placeholder>`. Prose such as
// "Not in pstack:" at the end of a line is left alone.
const REFERENCE = new RegExp(`\\b${OLD}:(?=[a-z<])`, "g");

const changed = [];

function update(path, transform) {
  const before = readFileSync(path, "utf8");
  const after = transform(before);
  if (after === before) return;
  changed.push(relative(repo, path).split(sep).join("/"));
  if (!check) writeFileSync(path, after);
}

function markdownUnder(dir) {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith(".md"))
    .map((entry) => join(entry.parentPath, entry.name));
}

update(join(repo, ".claude-plugin", "marketplace.json"), (text) => {
  const data = JSON.parse(text);
  const entry = data.plugins.find((p) => p.name === OLD || p.name === NEW);
  if (!entry) throw new Error(`marketplace.json has no "${OLD}" or "${NEW}" plugin entry`);
  entry.name = NEW;
  return JSON.stringify(data, null, 2) + "\n";
});

update(join(plugin, ".claude-plugin", "plugin.json"), (text) => {
  const data = JSON.parse(text);
  data.name = NEW;
  data.displayName = DISPLAY_NAME;
  return JSON.stringify(data, null, 2) + "\n";
});

for (const dir of ["skills", "agents", "hooks"]) {
  for (const path of markdownUnder(join(plugin, dir))) {
    const rel = relative(plugin, path).split(sep).join("/");
    if (OTHER_RUNTIMES.some((pattern) => pattern.test(rel))) continue;
    update(path, (text) => text.replace(REFERENCE, `${NEW}:`));
  }
}

if (changed.length === 0) {
  console.log(`Already renamed to ${NEW}.`);
} else {
  console.log(`${check ? "Needs rename" : "Renamed"} (${changed.length} files):`);
  for (const file of changed) console.log(`  ${file}`);
  if (check) process.exit(1);
}
