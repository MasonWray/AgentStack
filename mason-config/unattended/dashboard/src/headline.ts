import type { ShiftSummary, Snapshot } from "../shared/types.ts";
import { clock, duration } from "./format.ts";

const QUIET = 10 * 60_000;
// run.ps1 restarts a shift after 60 silent minutes unless told otherwise, then waits up to 15.
const TOO_QUIET = 80 * 60_000;
const LATE = 5 * 60_000;

interface Headline {
  tone: "on" | "waiting" | "over" | "stoppedEarly";
  title: string;
  details: string[];
}

export function headline({ phase, shifts, shift, supervisorLog, stopRequested, now }: Snapshot): Headline {
  const latest: ShiftSummary | undefined = shifts[0];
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
      if (stopRequested) details.push("The run will stop after this shift.");
      return { tone: "on", title: `Shift ${phase.shift} is running`, details };
    }
    case "betweenShifts": {
      const due = phase.retryAt ?? supervisorLog[0]?.at ?? now;
      const next = stopRequested
        ? "The run is about to stop."
        : phase.retryAt === null ? "The next one starts soon." : `The next try is at about ${clock(phase.retryAt, now)}.`;
      const details = now - due > LATE
        ? [`The next shift was due at about ${clock(due, now)} and hasn't started, so the run may have been cut off. Check its window.`]
        : [next];
      return stoppedEarly
        ? { tone: "stoppedEarly", title: `Shift ${latest.number} stopped early`, details }
        : { tone: "waiting", title: "Between shifts", details };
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
