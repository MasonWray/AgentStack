import { useState, type PointerEvent } from "react";
import { COORDINATOR, type ShiftSummary, type Worker } from "../shared/types.ts";
import { ago, clock, count, duration, timeOfDay } from "./format.ts";

const BUCKET_MINUTES = [1, 2, 5, 10, 15, 30];
const MOST_BARS = 100;
const MINUTE = 60_000;

/** The stretch of time the strips cover, cut into equal buckets. */
interface Scale {
  start: number;
  end: number;
  bucket: number;
  tallest: number;
}

function buckets(worker: Worker, bucket: number): Map<number, number> {
  const steps = new Map<number, number>();
  for (const [minute, n] of worker.activity) {
    const key = Math.floor(minute / bucket);
    steps.set(key, (steps.get(key) ?? 0) + n);
  }
  return steps;
}

function makeScale(workers: Worker[], from: number, to: number): Scale {
  const start = Math.floor(from / MINUTE);
  const end = Math.max(Math.ceil(to / MINUTE), start + 10);
  const bucket = BUCKET_MINUTES.find((b) => (end - start) / b <= MOST_BARS) ?? 60;
  const tallest = Math.max(1, ...workers.flatMap((w) => [...buckets(w, bucket).values()]));
  return { start, end, bucket, tallest };
}

function Strip({ worker, scale }: { worker: Worker; scale: Scale }) {
  const [hovered, setHovered] = useState<number | null>(null);
  const { start, end, bucket, tallest } = scale;
  const steps = buckets(worker, bucket);
  const width = end - start;
  const bars = [...steps].map(([key, n]) => {
    const height = Math.max(1.5, (n / tallest) * 24);
    return `M${key * bucket - start + bucket * 0.12} 26v${-height}h${bucket * 0.76}v${height}z`;
  });
  const aliveFrom = Math.max(0, (worker.startedAt ?? start * MINUTE) / MINUTE - start);
  const aliveTo = Math.min(width, (worker.endedAt ?? end * MINUTE) / MINUTE - start);

  const track = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const minute = start + ((event.clientX - box.left) / box.width) * width;
    setHovered(Math.floor(minute / bucket));
  };
  const left = hovered === null ? 0 : Math.min(100, Math.max(0, (((hovered + 0.5) * bucket - start) / width) * 100));
  return (
    <div className="strip" onPointerMove={track} onPointerLeave={() => setHovered(null)}>
      <svg viewBox={`0 0 ${width} 28`} preserveAspectRatio="none" aria-hidden="true">
        <rect className="alive" x={aliveFrom} y={26} width={Math.max(0, aliveTo - aliveFrom)} height={2} />
        <path d={bars.join("")} />
      </svg>
      {hovered !== null && (
        <>
          <i className="cursor" style={{ left: `${left}%` }} />
          <span className={left > 50 ? "tip before" : "tip"} style={{ left: `${left}%` }}>
            {timeOfDay(hovered * bucket * MINUTE)}, {count(steps.get(hovered) ?? 0, "step")}
          </span>
        </>
      )}
    </div>
  );
}

function statusLine(worker: Worker, shiftIsOn: boolean, now: number): string {
  if (worker.status !== "working") {
    const word = { finished: "Finished", failed: "Didn't finish its task", stopped: "Was stopped" }[worker.status];
    return worker.endedAt === null ? word : `${word} at ${clock(worker.endedAt, now)}`;
  }
  if (!shiftIsOn) return worker.id === COORDINATOR ? "" : "Still working when the shift ended";
  return worker.startedAt === null ? "Working" : `Working for ${duration(now - worker.startedAt)}`;
}

interface LaneProps {
  worker: Worker;
  scale: Scale;
  shiftIsOn: boolean;
  now: number;
  selected: boolean;
  onSelect: () => void;
}

function Lane({ worker, scale, shiftIsOn, now, selected, onSelect }: LaneProps) {
  const { latest } = worker;
  const live = shiftIsOn && worker.status === "working";
  const tally = [statusLine(worker, shiftIsOn, now), count(worker.steps, "step")];
  if (live && latest?.at) tally.push(`${latest.inProgress ? "this one started" : "last active"} ${ago(latest.at, now)}`);
  return (
    <li>
      <button type="button" className={`lane ${worker.id === COORDINATOR ? "coordinator" : "agent"} ${live ? "live" : "still"}`} aria-pressed={selected} onClick={onSelect}>
        <span className="who">{worker.name}</span>
        <span className="doing">{latest ? latest.text : "Nothing yet"}</span>
        <span className="tally quiet">{tally.filter(Boolean).join(", ")}</span>
        <Strip worker={worker} scale={scale} />
      </button>
    </li>
  );
}

interface WorkersProps {
  workers: Worker[];
  shift: ShiftSummary;
  now: number;
  selected: string | null;
  onSelect: (id: string | null) => void;
}

export function Workers({ workers, shift, now, selected, onSelect }: WorkersProps) {
  const { outcome } = shift;
  const shiftIsOn = outcome.kind === "running";
  const lastSeen = Math.max(shift.startedAt, ...workers.map((w) => ((w.activity.at(-1)?.[0] ?? 0) + 1) * MINUTE));
  const end = shiftIsOn ? now : outcome.at ?? lastSeen;
  const scale = makeScale(workers, shift.startedAt, end);

  const isBusy = (w: Worker) => w.id === COORDINATOR || w.status === "working";
  const busy = workers.filter(isBusy);
  const done = workers.filter((w) => !isBusy(w)).reverse();
  const lanes = (list: Worker[]) => (
    <ul className="lanes">
      {list.map((worker) => (
        <Lane
          key={worker.id}
          {...{ worker, scale, shiftIsOn, now }}
          selected={selected === worker.id}
          onSelect={() => onSelect(selected === worker.id ? null : worker.id)}
        />
      ))}
    </ul>
  );

  return (
    <section className="workers">
      <div className="section-head">
        <h2>{shiftIsOn ? "Who's working" : `Who worked in shift ${shift.number}`}</h2>
        <p className="quiet">Bars are steps per {scale.bucket === 1 ? "minute" : `${scale.bucket} minutes`}. Select a row to see only its activity.</p>
      </div>
      {workers.length > 0 && (
        <div className="axis quiet">
          <span>{timeOfDay(scale.start * MINUTE)}</span>
          <span>{timeOfDay(((scale.start + scale.end) / 2) * MINUTE)}</span>
          <span>{shiftIsOn && scale.end * MINUTE - now < 2 * MINUTE ? "Now" : timeOfDay(scale.end * MINUTE)}</span>
        </div>
      )}
      {workers.length === 0 ? <p className="empty">Nothing has happened in this shift yet.</p> : lanes(busy)}
      {done.length > 0 && (
        <details className="done" open={!shiftIsOn}>
          <summary>{count(done.length, "agent that has", "agents that have")} ended</summary>
          {lanes(done)}
        </details>
      )}
    </section>
  );
}
