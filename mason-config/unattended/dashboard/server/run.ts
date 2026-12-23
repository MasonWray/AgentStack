import { existsSync, readdirSync, statSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import type { Note, ShiftView, Snapshot, Usage } from "../shared/types.ts";
import { LineTail, SettledFile } from "./files.ts";
import { ShiftLog } from "./shift-log.ts";
import { parseShiftTimes, parseSupervisorLog } from "./supervisor.ts";

export const RUNS_FOLDER = "C:/runs";
const LOG_ENTRIES = 200;
const NOTE_LENGTH = 100_000;

export function newestRun(root = RUNS_FOLDER): string | null {
  const logsTime = (run: string) => statSync(join(run, "logs")).mtimeMs;
  const runs = existsSync(root) ? readdirSync(root).map((name) => join(root, name)) : [];
  return runs.filter(isRunFolder).sort((a, b) => logsTime(b) - logsTime(a))[0] ?? null;
}

export const isRunFolder = (folder: string) => existsSync(join(folder, "logs"));

class ShiftFiles {
  readonly log = new ShiftLog();
  readonly #tail: LineTail;
  readonly #prompt: SettledFile;
  #reading: Promise<void> | null = null;

  constructor(logs: string, readonly number: number) {
    const name = join(logs, `shift-${String(number).padStart(3, "0")}`);
    this.#tail = new LineTail(`${name}.jsonl`);
    this.#prompt = new SettledFile(`${name}.prompt.txt`);
  }

  /** Page requests can overlap, and two reads at once would add the same lines twice. */
  update(): Promise<void> {
    this.#reading ??= this.#tail.read((line) => this.log.add(line)).finally(() => { this.#reading = null; });
    return this.#reading;
  }

  view({ who, limit }: { who: string | null; limit: number }): ShiftView {
    const times = parseShiftTimes(this.#prompt.read()?.text ?? "");
    const feed = who ? this.log.feed.filter((item) => item.who === who) : this.log.feed;
    return {
      number: this.number,
      wrapUpAt: times?.wrapUpAt ?? null,
      forcedStopAt: times?.forcedStopAt ?? null,
      lastActivityAt: this.log.lastActivityAt,
      workers: this.log.workers(),
      feed: feed.slice(-limit).reverse(),
      feedTotal: feed.length,
    };
  }
}

export interface SnapshotRequest {
  /** Null for the newest shift. */
  shift: number | null;
  /** Null for everyone. */
  who: string | null;
  limit: number;
}

/** Reads one run's folder. It never writes to it. */
export class Run {
  readonly folder: string;
  readonly #supervisorLog: SettledFile;
  readonly #status: SettledFile;
  readonly #report: SettledFile;
  readonly #shifts = new Map<number, ShiftFiles>();

  constructor(folder: string) {
    this.folder = resolve(folder);
    this.#supervisorLog = new SettledFile(join(this.folder, "logs", "supervisor.log"));
    this.#status = new SettledFile(join(this.folder, "game", ".run", "STATUS.md"));
    this.#report = new SettledFile(join(this.folder, "game", ".run", "REPORT.md"));
  }

  async snapshot({ shift, who, limit }: SnapshotRequest): Promise<Snapshot> {
    const { phase, shifts, entries } = parseSupervisorLog(this.#supervisorLog.read()?.text ?? "");
    const numbers = shifts.map((s) => s.number).reverse();
    const shown = shift !== null && numbers.includes(shift) ? shift : numbers[0];
    const usage = await this.#latestUsage(numbers);
    return {
      run: { name: basename(this.folder), folder: this.folder },
      now: Date.now(),
      phase,
      stopRequested: existsSync(join(this.folder, "STOP")),
      shifts: shifts.reverse(),
      supervisorLog: entries.slice(-LOG_ENTRIES).reverse(),
      usage,
      notes: { status: this.#note(this.#status), report: this.#note(this.#report) },
      shift: shown === undefined ? null : (await this.#updated(shown)).view({ who, limit }),
    };
  }

  #note(file: SettledFile): Note | null {
    const note = file.read();
    return note && { ...note, text: note.text.slice(0, NOTE_LENGTH) };
  }

  async #updated(number: number): Promise<ShiftFiles> {
    let files = this.#shifts.get(number);
    if (!files) this.#shifts.set(number, (files = new ShiftFiles(join(this.folder, "logs"), number)));
    await files.update();
    return files;
  }

  /** A shift that has only just started may hold no reading yet, so this looks back until it finds one. */
  async #latestUsage(newestFirst: number[]): Promise<Usage> {
    const usage: Usage = { fiveHour: null, sevenDay: null };
    for (const number of newestFirst) {
      const found = (await this.#updated(number)).log.usage;
      usage.fiveHour ??= found.fiveHour;
      usage.sevenDay ??= found.sevenDay;
      if (usage.fiveHour && usage.sevenDay) break;
    }
    return usage;
  }
}
