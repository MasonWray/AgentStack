import { memo, useState } from "react";
import { COORDINATOR, type FeedItem, type ShiftView } from "../shared/types.ts";
import { count, exactTime, timeOfDay } from "./format.ts";
import { RichText } from "./RichText.tsx";

const LONG_TEXT = 420;

function Said({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  const long = text.length > LONG_TEXT || text.split("\n").length > 6;
  return (
    <>
      <div className={long && !open ? "clamped" : undefined}><RichText text={text} /></div>
      {long && <button type="button" className="link" onClick={() => setOpen(!open)}>{open ? "Show less" : "Show all"}</button>}
    </>
  );
}

interface RowProps {
  item: FeedItem;
  /** Null when the row above is by the same worker. */
  name: string | null;
}

// Steps never change once logged, so a row only needs drawing again if its name appears or goes.
const Row = memo(
  function Row({ item, name }: RowProps) {
    return (
      <li className={`${item.kind} ${item.who === COORDINATOR ? "coordinator" : "agent"} ${name ? "first" : ""}`}>
        {name && <span className="who">{name}</span>}
        {item.at !== null && <time dateTime={new Date(item.at).toISOString()} title={exactTime(item.at)}>{timeOfDay(item.at)}</time>}
        <div className="what">
          {item.kind === "said" ? <Said text={item.text} /> : item.kind === "failed" ? `That step didn't work: ${item.text}` : item.text}
        </div>
      </li>
    );
  },
  (a, b) => a.item.seq === b.item.seq && a.name === b.name,
);

interface FeedProps {
  shift: ShiftView;
  who: string | null;
  onShowEveryone: () => void;
  onShowMore: () => void;
}

export function Feed({ shift, who, onShowEveryone, onShowMore }: FeedProps) {
  const names = new Map(shift.workers.map((w) => [w.id, w.name]));
  const { feed, feedTotal } = shift;
  return (
    <section className="feed">
      <div className="section-head">
        <h2>{who ? `Activity from ${names.get(who) ?? "this agent"}` : "Activity"}</h2>
        {who ? <button type="button" className="link" onClick={onShowEveryone}>Show everyone</button> : <p className="quiet">Newest first</p>}
      </div>
      {feed.length === 0 && <p className="empty">Nothing here yet.</p>}
      <ol>
        {feed.map((item, i) => (
          <Row key={item.seq} item={item} name={feed[i - 1]?.who === item.who ? null : names.get(item.who) ?? "Agent"} />
        ))}
      </ol>
      {feed.length < feedTotal && (
        <p className="more">
          <button type="button" onClick={onShowMore}>Show earlier activity</button>
          <span className="quiet">Showing the newest {feed.length.toLocaleString()} of {count(feedTotal, "entry", "entries")}</span>
        </p>
      )}
    </section>
  );
}
