import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Run } from "./run.ts";

const HOST = "127.0.0.1";
const FIRST_PORT = 4777;
const PORTS_TO_TRY = 20;
const MAX_FEED = 5000;

const HEADERS = {
  "Cache-Control": "no-store",
  "Content-Security-Policy": "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
};

const wholeNumber = (text: string | null) => (text !== null && /^\d{1,9}$/.test(text) ? Number(text) : null);

interface PageFile {
  body: Buffer<ArrayBuffer>;
  type: string;
}

/**
 * The page's files, held in memory. A request can only ever name one of them, and a second dashboard
 * that rebuilds the page can't take them away.
 */
function pageFiles(folder: string): Map<string, PageFile> {
  const files = new Map<string, PageFile>();
  for (const entry of readdirSync(folder, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const path = join(entry.parentPath, entry.name);
    const url = path.slice(folder.length).replaceAll("\\", "/");
    files.set(url === "/index.html" ? "/" : url, { body: readFileSync(path), type: Bun.file(path).type });
  }
  return files;
}

export function createHandler(run: Run, pageFolder: string): (request: Request) => Promise<Response> {
  const files = pageFiles(pageFolder);
  const reply = (body: string, status: number) => new Response(body, { status, headers: HEADERS });

  return async (request) => {
    const url = new URL(request.url);
    // Another website could point its own name at this computer to read the page. Its name gives it away.
    if (url.hostname !== HOST && url.hostname !== "localhost") return reply("Not found", 404);
    if (request.method !== "GET") return reply("This dashboard only reads.", 405);
    if (url.pathname === "/api/snapshot") {
      const snapshot = await run.snapshot({
        shift: wholeNumber(url.searchParams.get("shift")),
        who: url.searchParams.get("who"),
        limit: Math.min(wholeNumber(url.searchParams.get("limit")) ?? 100, MAX_FEED),
      });
      return Response.json(snapshot, { headers: HEADERS });
    }
    const file = files.get(url.pathname);
    return file ? new Response(file.body, { headers: { ...HEADERS, "Content-Type": file.type } }) : reply("Not found", 404);
  };
}

/** Asks by connecting, because on Windows Bun can listen on a port that is already in use. */
const isTaken = (port: number) =>
  Bun.connect({ hostname: HOST, port, socket: { data() {} } }).then(
    (socket) => { socket.end(); return true; },
    () => false,
  );

/** Starts on the first free port, so that two runs can be watched at once. */
export async function serve(run: Run, pageFolder: string): Promise<Bun.Server<undefined>> {
  for (let port = FIRST_PORT; port < FIRST_PORT + PORTS_TO_TRY; port++) {
    if (!(await isTaken(port))) {
      return Bun.serve({ hostname: HOST, port, fetch: createHandler(run, pageFolder), development: false });
    }
  }
  throw new Error(`Ports ${FIRST_PORT} to ${FIRST_PORT + PORTS_TO_TRY - 1} are all in use.`);
}
