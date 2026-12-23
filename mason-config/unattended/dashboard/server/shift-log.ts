import { COORDINATOR, type FeedItem, type Usage, type UsageReading, type Worker, type WorkerStatus } from "../shared/types.ts";

type Fields = { readonly [name: string]: unknown };

const isFields = (value: unknown): value is Fields =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const fields = (value: unknown): Fields => (isFields(value) ? value : {});
const list = (value: unknown): Fields[] => (Array.isArray(value) ? value.filter(isFields) : []);
const string = (value: unknown): string | null => (typeof value === "string" && value ? value : null);

const cut = (text: string, limit: number) => (text.length > limit ? `${text.slice(0, limit - 3)}...` : text);
const oneLine = (value: unknown, limit: number) => cut((string(value) ?? "").replace(/\s+/g, " ").trim(), limit);
const fileName = (path: unknown) => (string(path) ?? "a file").split(/[\\/]/).slice(-2).join("/");

/** What a tool call does, in the same words as watch.mjs. */
function describe(name: string, input: Fields): string {
  switch (name) {
    case "Read": return `reads ${fileName(input.file_path)}`;
    case "Edit": return `edits ${fileName(input.file_path)}`;
    case "Write": return `writes ${fileName(input.file_path)}`;
    case "Grep": case "Glob": return `searches for ${oneLine(input.pattern, 80)}`;
    case "Agent": return `starts an agent: ${oneLine(input.description, 140)}`;
    case "Skill": return `uses the ${oneLine(input.skill, 80)} skill`;
    case "Bash": case "PowerShell": return `runs: ${oneLine(input.description ?? input.command, 140)}`;
    case "WebSearch": return `searches the web for ${oneLine(input.query, 80)}`;
    case "SendMessage": return "sends a message to another agent";
    case "SubagentHandback": return "hands its work back";
    default: return `uses ${name}`;
  }
}

/** How a background task's end is reported. Anything else means it is still going. */
const ENDINGS: { readonly [status: string]: WorkerStatus | undefined } = {
  completed: "finished",
  failed: "failed",
  stopped: "stopped",
  killed: "stopped",
};

interface WorkerRecord extends Omit<Worker, "latest" | "activity"> {
  latest: { text: string; at: number | null; call: string | null } | null;
  activity: Map<number, number>;
}

/** Builds up what happened in one shift from its log, one line at a time. */
export class ShiftLog {
  readonly feed: FeedItem[] = [];
  readonly usage: Usage = { fiveHour: null, sevenDay: null };
  lastActivityAt: number | null = null;
  readonly #workers = new Map<string, WorkerRecord>();
  readonly #openCalls = new Set<string>();

  add(line: string): void {
    let event: Fields;
    try {
      event = fields(JSON.parse(line));
    } catch {
      return; // A shift that was killed can leave a broken line behind.
    }
    // Some events carry no time of their own. The nearest earlier one is close enough.
    const time = Date.parse(string(event.timestamp) ?? string(event.written_at) ?? "");
    if (!Number.isNaN(time)) this.lastActivityAt = time;

    switch (event.type) {
      case "assistant": return this.#addWork(event);
      case "user": return this.#addResults(event);
      case "system": return this.#addTaskNews(event);
      case "rate_limit_event": return this.#addUsage(event);
    }
  }

  workers(): Worker[] {
    return [...this.#workers.values()].map(({ latest, activity, ...worker }) => ({
      ...worker,
      latest: latest && {
        text: latest.text,
        at: latest.at,
        inProgress: latest.call !== null && this.#openCalls.has(latest.call),
      },
      activity: [...activity],
    }));
  }

  #worker(event: Fields): WorkerRecord {
    const id = string(event.parent_tool_use_id) ?? COORDINATOR;
    return this.#workers.get(id) ?? this.#addWorker(id, id === COORDINATOR ? "Coordinator" : event.task_description, null);
  }

  #addWorker(id: string, name: unknown, startedBy: string | null): WorkerRecord {
    const worker: WorkerRecord = {
      id,
      name: oneLine(name, 140) || "Agent",
      startedBy,
      startedAt: this.lastActivityAt,
      endedAt: null,
      status: "working",
      steps: 0,
      latest: null,
      activity: new Map(),
    };
    this.#workers.set(id, worker);
    return worker;
  }

  #addWork(event: Fields): void {
    const at = this.lastActivityAt;
    const worker = this.#worker(event);
    // An agent that already reported back can be given more to do.
    worker.status = "working";
    worker.endedAt = null;

    for (const part of list(fields(event.message).content)) {
      const text = part.type === "text" ? string(part.text)?.trim() : undefined;
      const tool = part.type === "tool_use" ? string(part.name) : null;
      if (text) {
        this.#say(worker, "said", cut(text, 6000));
        worker.latest = { text: oneLine(text.replace(/\*\*|`/g, ""), 300), at, call: null };
      } else if (tool) {
        const input = fields(part.input);
        const call = string(part.id);
        const action = describe(tool, input);
        this.#say(worker, "did", action);
        worker.latest = { text: action, at, call };
        if (call) this.#openCalls.add(call);
        if (call && tool === "Agent") this.#addWorker(call, input.description, worker.id);
      } else continue;
      worker.steps++;
      if (at !== null) {
        const minute = Math.floor(at / 60_000);
        worker.activity.set(minute, (worker.activity.get(minute) ?? 0) + 1);
      }
    }
  }

  #addResults(event: Fields): void {
    for (const part of list(fields(event.message).content)) {
      const call = string(part.tool_use_id);
      if (call) this.#openCalls.delete(call);
      if (part.is_error !== true) continue;
      const refused = this.#workers.get(call ?? "");
      if (refused) {
        // The call that starts an agent failed, so there never was one.
        refused.status = "failed";
        refused.endedAt = this.lastActivityAt;
      }
      const text = Array.isArray(part.content) ? list(part.content).map((c) => string(c.text) ?? "").join(" ") : part.content;
      this.#say(this.#worker(event), "failed", oneLine(text, 300));
    }
  }

  #addTaskNews(event: Fields): void {
    const worker = this.#workers.get(string(event.tool_use_id) ?? "");
    if (!worker) return; // Commands run as tasks too. Only agents have a worker.
    const ending = event.subtype === "task_notification" ? ENDINGS[string(event.status) ?? ""] : undefined;
    if (ending) {
      worker.status = ending;
      worker.endedAt = this.lastActivityAt;
    } else if (event.subtype === "task_started") {
      worker.status = "working";
      worker.endedAt = null;
    }
  }

  #addUsage(event: Fields): void {
    const windows = fields(fields(event.rate_limit_info).unifiedWindows);
    this.usage.fiveHour = this.#reading(windows.five_hour) ?? this.usage.fiveHour;
    this.usage.sevenDay = this.#reading(windows.seven_day) ?? this.usage.sevenDay;
  }

  #reading(value: unknown): UsageReading | null {
    const { utilization, resetsAt, status } = fields(value);
    if (typeof utilization !== "number" || typeof resetsAt !== "number") return null;
    return {
      usedPercent: Math.round(utilization * 100),
      resetsAt: resetsAt * 1000,
      limitReached: status === "rejected",
      takenAt: this.lastActivityAt,
    };
  }

  #say(worker: WorkerRecord, kind: FeedItem["kind"], text: string): void {
    this.feed.push({ seq: this.feed.length, at: this.lastActivityAt, who: worker.id, kind, text });
  }
}
