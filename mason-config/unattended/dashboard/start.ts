// Show what an unattended run is doing, live, in a browser. It only reads the run's
// files, so opening and closing it never affects the run.
//
// Usage: bun start.ts [run folder] [--no-open]     (default: the newest run in C:\runs)
import { join } from "node:path";
import { isRunFolder, newestRun, Run, RUNS_FOLDER } from "./server/run.ts";
import { serve } from "./server/server.ts";

const fail = (message: string): never => {
  console.error(message);
  process.exit(1);
};

const args = process.argv.slice(2);
const folder =
  args.find((arg) => !arg.startsWith("--")) ??
  newestRun() ??
  fail(`No runs in ${RUNS_FOLDER}. Give the run's folder: bun start.ts <folder>`);
if (!isRunFolder(folder)) fail(`${folder} isn't a run folder.`);

// Installing does nothing once the packages are there, and building takes about a second.
for (const command of [["install", "--frozen-lockfile"], ["--bun", "vite", "build", "--logLevel", "warn"]]) {
  const { exitCode, stdout, stderr } = Bun.spawnSync([process.execPath, ...command], { cwd: import.meta.dir });
  if (exitCode !== 0) fail(`Couldn't get the page ready.\n${stdout}${stderr}`);
}

const run = new Run(folder);
const { url } = await serve(run, join(import.meta.dir, "dist"));
console.log(`Watching ${run.folder} at ${url}\nPress Ctrl+C to stop watching. The run carries on.`);
if (!args.includes("--no-open")) Bun.spawn(["explorer.exe", url.href]);
