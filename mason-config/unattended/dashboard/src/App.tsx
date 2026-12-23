import { useEffect, useState } from "react";
import { Feed } from "./Feed.tsx";
import { headline } from "./headline.ts";
import { Notes, Shifts } from "./Side.tsx";
import { Usage } from "./Usage.tsx";
import { useSnapshot } from "./useSnapshot.ts";
import { Workers } from "./Workers.tsx";

const PAGE = 100;
const MORE = 400;

export function App() {
  const [chosenShift, setChosenShift] = useState<number | null>(null);
  const [who, setWho] = useState<string | null>(null);
  const [limit, setLimit] = useState(PAGE);
  const { snapshot, lost } = useSnapshot({ shift: chosenShift, who, limit });

  // The page moves on to a new shift by itself, and the selected agent isn't part of that one.
  const shownNumber = snapshot?.shift?.number;
  useEffect(() => setWho(null), [shownNumber]);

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
