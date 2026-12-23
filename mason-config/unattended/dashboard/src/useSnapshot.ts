import { useEffect, useState } from "react";
import type { Snapshot } from "../shared/types.ts";

interface Request {
  shift: number | null;
  who: string | null;
  limit: number;
}

/** Asks for the run's state once a second, and again at once when the request changes. */
export function useSnapshot({ shift, who, limit }: Request): { snapshot: Snapshot | null; lost: boolean } {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [lost, setLost] = useState(false);

  useEffect(() => {
    const query = new URLSearchParams({ limit: String(limit) });
    if (shift !== null) query.set("shift", String(shift));
    if (who !== null) query.set("who", who);
    const stop = new AbortController();
    let timer: ReturnType<typeof setTimeout>;

    const ask = async () => {
      try {
        const response = await fetch(`/api/snapshot?${query}`, { signal: stop.signal });
        if (!response.ok) throw new Error(`The server answered ${response.status}.`);
        const next: Snapshot = await response.json();
        if (stop.signal.aborted) return;
        setSnapshot(next);
        setLost(false);
      } catch {
        if (stop.signal.aborted) return;
        setLost(true);
      }
      timer = setTimeout(ask, 1000);
    };
    void ask();
    return () => {
      stop.abort();
      clearTimeout(timer);
    };
  }, [shift, who, limit]);

  return { snapshot, lost };
}
