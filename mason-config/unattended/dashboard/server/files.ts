import { readFileSync, statSync } from "node:fs";
import { open } from "node:fs/promises";

const CHUNK = 1024 * 1024;
const NEWLINE = 10;

const isMissingOrBusy = (error: unknown) =>
  error instanceof Error && "code" in error && ["ENOENT", "EBUSY", "EPERM"].includes(String(error.code));

/** Reads the whole lines added to a growing file since the last read. */
export class LineTail {
  #offset = 0;
  #rest = Buffer.alloc(0);
  readonly #path: string;
  readonly #chunkSize: number;

  constructor(path: string, chunkSize = CHUNK) {
    this.#path = path;
    this.#chunkSize = chunkSize;
  }

  async read(onLine: (line: string) => void): Promise<void> {
    let file;
    try {
      file = await open(this.#path, "r");
    } catch (error) {
      if (isMissingOrBusy(error)) return;
      throw error;
    }
    try {
      const chunk = Buffer.alloc(this.#chunkSize);
      while (true) {
        const { bytesRead } = await file.read(chunk, 0, chunk.length, this.#offset);
        if (bytesRead === 0) return;
        this.#offset += bytesRead;
        const data = Buffer.concat([this.#rest, chunk.subarray(0, bytesRead)]);
        // Bytes after the last line break may be half an event or half a character, so they wait.
        const end = data.lastIndexOf(NEWLINE) + 1;
        this.#rest = data.subarray(end);
        if (end === 0) continue;
        for (const line of data.toString("utf8", 0, end).split("\n")) if (line.trim()) onLine(line);
      }
    } finally {
      await file.close();
    }
  }
}

export interface TextFile {
  text: string;
  updatedAt: number;
}

/**
 * Reads a small text file, but only once it has stopped changing.
 *
 * Runs started with an older run.ps1 log with Add-Content, which fails while anything has the file
 * open, and that ends the run. Checking the size and time doesn't open the file, so that is all that
 * happens while the supervisor may still be writing. The read is synchronous to keep the file open
 * for as short a time as possible.
 */
export class SettledFile {
  #current: TextFile | null = null;
  #size = -1;
  readonly #path: string;
  readonly #settleMs: number;

  constructor(path: string, settleMs = 3000) {
    this.#path = path;
    this.#settleMs = settleMs;
  }

  read(now = Date.now()): TextFile | null {
    try {
      const { mtimeMs, size } = statSync(this.#path);
      const unchanged = this.#current?.updatedAt === mtimeMs && this.#size === size;
      if (unchanged || now - mtimeMs < this.#settleMs) return this.#current;
      this.#current = { text: readFileSync(this.#path, "utf8").replace(/^\uFEFF/, ""), updatedAt: mtimeMs };
      this.#size = size;
    } catch (error) {
      if (!isMissingOrBusy(error)) throw error;
    }
    return this.#current;
  }
}
