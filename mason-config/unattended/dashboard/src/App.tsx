import { useEffect, useState } from "react";
import type { ShiftSummary, Snapshot } from "../shared/types.ts";
import { Feed } from "./Feed.tsx";
import { clock, duration } from "./format.ts";
import { Notes, Shifts } from "./Side.tsx";
import { Usage } from "./Usage.tsx";
import { useSnapshot } from "./useSnapshot.ts";
import { Workers } from "./Workers.tsx";

const PAGE = 100;
const MORE = 400;
const QUIET = 10 * 60_000;
// run.ps1 restarts a shift after 60 silent minutes unless told otherwise, then waits up to 15.
const TOO_QUIET = 80 * 60_000;

interface Headline {
  tone: "on" | "waiting" | "over" | "stoppedEarly";
  title: string;
  details: string[];
}

function headline({ phase, shifts, shift, stopRequested, now }: Snapshot): Headline {
  const latest: ShiftSummary | undefined = shifts[0];
  const stopping = stopRequested ? ["It will stop after this shift."] : [];
  const stoppedEarly = latest?.outcome.kind === "stoppedEarly";
  switch (phase.kind) {
    case "notStarted":
      return { tone: "waiting", title: "This run hasn't started yet", details: ["Activity shows up here once it does."] };
    case "running": {
      const details = latest ? [`Started ${clock(latest.startedAt, now)}.`] : [];
      if (shift?.number === phase.shift) {
        const { wrapUpAt, forcedStopAt, lastActivityAt } = shift;
        if (wrapUpAt) details.push(wrapUpAt > now ? `Wraps up at ${clock(wrapUpAt, now)}, in ${duration(wrapUpAt - now)}.` : `Wrap-up began at ${clock(wrapUpAt, now)}.`);
        if (forcedStopAt) details.push(`Forced stop at ${clock(forcedStopAt, now)}.`);
        const silence = now - (lastActivityAt ?? latest?.startedAt ?? now);
        if (silence > QUIET) details.push(`Nothing new for ${duration(silence)}.`);
        if (silence > TOO_QUIET) details.push("The supervisor would normally have restarted it by now, so the run may have been cut off. Check its window.");
      }
      return { tone: "on", title: `Shift ${phase.shift} is running`, details: [...details, ...stopping] };
    }
    case "betweenShifts": {
      const next = phase.retryAt === null ? "The next one starts soon." : `The next try is at about ${clock(phase.retryAt, now)}.`;
      return stoppedEarly
        ? { tone: "stoppedEarly", title: `Shift ${latest.number} stopped early`, details: [next, ...stopping] }
        : { tone: "waiting", title: "Between shifts", details: [next, ...stopping] };
    }
    case "over": {
      const endings = { finished: "finished normally", stoppedEarly: "stopped early", interrupted: "was ended partway", running: "was still going" };
      const last = latest ? [`Its last shift ${endings[latest.outcome.kind]}.`] : [];
      return {
        tone: stoppedEarly ? "stoppedEarly" : "over",
        title: "This run is over",
        details: [`It stopped at ${clock(phase.at, now)}. Nothing is running now.`, ...last, ...(phase.reason ? [phase.reason] : [])],
      };
    }
  }
}

export function App() {
  const [chosenShift, setChosenShift] = useState<number | null>(null);
  const [who, setWho] = useState<string | null>(null);
  const [limit, setLimit] = useState(PAGE);
  const { snapshot, lost } = useSnapshot({ shift: chosenShift, who, limit });

  const head = snapshot && headline(snapshot);
  const pageTitle = snapshot && head ? `${head.title}: ${snapshot.run.name}` : "Unattended run";
  useEffect(() => { document.title = pageTitle; }, [pageTitle]);

  const goneMessage = "The dashboard has stopped, so this page isn't updating. The run isn't affected. Start the dashboard again to carry on watching.";
  if (!snapshot || !head) return <p className="opening">{lost ? goneMessage : "Reading the run's logs…"}</p>;

  const { run, shifts, shift, usage, notes, supervisorLog, now, phase } = snapshot;
  const newest = shifts[0]?.number ?? null;
  const shown = shifts.find((s) => s.number === shift?.number);
  const chooseShift = (number: number | null) => {
    setChosenShift(number);
    setWho(null);
    setLimit(PAGE);
  };
  const chooseWho = (id: string | null) => {
    setWho(id);
    setLimit(PAGE);
  };

  return (
    <>
      {lost && <p className="lost" role="alert">{goneMessage}</p>}
      <header>
        <div className={`state ${head.tone}`}>
          <p className="run" title={run.folder}>{run.name}</p>
          <h1>{head.title}</h1>
          <p>{head.details.join(" ")}</p>
        </div>
        <Usage usage={usage} now={now} />
      </header>
      {shown && newest !== null && shown.number !== newest && (
        <p className="looking-back">
          You're looking at shift {shown.number}.
          <button type="button" className="link" onClick={() => chooseShift(null)}>Go to the latest shift</button>
        </p>
      )}
      <main>
        {shown && shift && <Workers key={shift.number} workers={shift.workers} shift={shown} now={now} selected={who} onSelect={chooseWho} />}
        {shift && (
          <Feed key={`feed-${shift.number}`} shift={shift} who={who} onShowEveryone={() => chooseWho(null)} onShowMore={() => setLimit(limit + MORE)} />
        )}
        <aside>
          <Shifts shifts={shifts} log={supervisorLog} shown={shift?.number ?? null} now={now} onSelect={(number) => chooseShift(number === newest ? null : number)} />
          <Notes notes={notes} startOn={phase.kind === "over" ? "report" : "status"} now={now} />
        </aside>
      </main>
    </>
  );
}
