import type { Usage as UsageReadings, UsageReading } from "../shared/types.ts";
import { viewUsage } from "../shared/usage.ts";
import { ago, clock } from "./format.ts";

function Limit({ name, reading, now }: { name: string; reading: UsageReading | null; now: number }) {
  const view = viewUsage(reading, now);
  if (view.kind === "missing") {
    return <div className="limit"><h3>{name}</h3><p className="quiet">No reading in this run's logs yet.</p></div>;
  }
  const { usedPercent, resetsAt, limitReached, takenAt } = view.reading;
  const taken = takenAt === null ? "Time of reading unknown." : `Read ${ago(takenAt, now)}, at ${clock(takenAt, now)}.`;
  if (view.kind === "outOfDate") {
    return (
      <div className="limit">
        <h3>{name}</h3>
        <p>Out of date. This limit reset at {clock(resetsAt, now)}, and there's no reading since.</p>
        <p className="quiet">It was {usedPercent}% before that. {taken}</p>
      </div>
    );
  }
  return (
    <div className="limit">
      <h3>{name}</h3>
      <p className="used"><b>{usedPercent}%</b> used{limitReached && ". Limit reached"}</p>
      <div className="meter" role="meter" aria-label={`${name}, percent used`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(usedPercent, 100)}>
        <div style={{ width: `${Math.min(usedPercent, 100)}%` }} />
      </div>
      <p className="quiet">Resets {clock(resetsAt, now)}.<br />{taken}</p>
    </div>
  );
}

export function Usage({ usage, now }: { usage: UsageReadings; now: number }) {
  return (
    <section className="usage" aria-label="Claude usage limits">
      <h2>Claude usage, whole account</h2>
      <div className="limits">
        <Limit name="5-hour limit" reading={usage.fiveHour} now={now} />
        <Limit name="7-day limit" reading={usage.sevenDay} now={now} />
      </div>
    </section>
  );
}
