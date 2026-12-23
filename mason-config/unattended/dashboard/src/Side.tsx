import { useState } from "react";
import type { Note, ShiftSummary, Snapshot, SupervisorEntry } from "../shared/types.ts";
import { ago, clock, count, duration } from "./format.ts";
import { RichText } from "./RichText.tsx";

function outcomeText({ outcome }: ShiftSummary): string {
  switch (outcome.kind) {
    case "running": return "Running now";
    case "finished": {
      const blocked = outcome.blocked ? `, ${count(outcome.blocked, "blocked action")}` : "";
      return `Finished with ${count(outcome.commits, "commit")}${blocked}`;
    }
    case "stoppedEarly": return `Stopped early with ${count(outcome.commits, "commit")}`;
    case "interrupted": return outcome.at === null ? "Cut off partway" : "Ended partway, when the run was stopped";
  }
}

interface ShiftsProps {
  shifts: ShiftSummary[];
  log: SupervisorEntry[];
  shown: number | null;
  now: number;
  onSelect: (shift: number) => void;
}

export function Shifts({ shifts, log, shown, now, onSelect }: ShiftsProps) {
  return (
    <section className="shifts">
      <h2>Shifts</h2>
      {shifts.length === 0 && <p className="empty">No shift has started yet.</p>}
      <ol>
        {shifts.map((shift) => {
          const { number, startedAt, outcome } = shift;
          const endedAt = outcome.kind === "running" ? now : outcome.at;
          return (
            <li key={`${number}-${startedAt}`}>
              <button type="button" className={outcome.kind} aria-pressed={shown === number} onClick={() => onSelect(number)}>
                <b>{number}</b>
                <span className="outcome">{outcomeText(shift)}</span>
                <span className="quiet">{clock(startedAt, now)}{endedAt !== null && `, ${duration(endedAt - startedAt)}`}</span>
                {outcome.kind === "stoppedEarly" && outcome.reason && <span className="reason">{outcome.reason}</span>}
              </button>
            </li>
          );
        })}
      </ol>
      {log.length > 0 && (
        <details>
          <summary>Supervisor log</summary>
          <ol className="log">
            {log.map((entry, i) => (
              <li key={log.length - i} className={entry.stoppedEarly ? "stoppedEarly" : undefined}>
                <time>{clock(entry.at, now)}</time> {entry.text}
              </li>
            ))}
          </ol>
        </details>
      )}
    </section>
  );
}

const NOTES = [
  { id: "status", label: "Status", missing: "The agents haven't written a status yet." },
  { id: "report", label: "Report", missing: "The agents haven't written a report yet." },
] as const;

export function Notes({ notes, startOn, now }: { notes: Snapshot["notes"]; startOn: keyof Snapshot["notes"]; now: number }) {
  const [chosen, setChosen] = useState<keyof Snapshot["notes"] | null>(null);
  const shown = chosen ?? startOn;
  const note: Note | null = notes[shown];
  return (
    <section className="notes">
      <div className="section-head">
        <h2>The agents' own notes</h2>
        <div className="switch">
          {NOTES.map(({ id, label }) => (
            <button key={id} type="button" aria-pressed={shown === id} onClick={() => setChosen(id)}>{label}</button>
          ))}
        </div>
      </div>
      {note ? (
        <>
          <p className="quiet">Updated {ago(note.updatedAt, now)}</p>
          <RichText text={note.text} />
        </>
      ) : <p className="empty">{NOTES.find(({ id }) => id === shown)?.missing}</p>}
    </section>
  );
}
