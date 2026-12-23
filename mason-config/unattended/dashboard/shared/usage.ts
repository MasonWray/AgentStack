import type { UsageReading } from "./types.ts";

export type UsageView =
  | { kind: "missing" }
  | { kind: "current"; reading: UsageReading }
  | { kind: "outOfDate"; reading: UsageReading };

/** A reading says nothing about now once its window has reset. */
export function viewUsage(reading: UsageReading | null, now: number): UsageView {
  if (!reading) return { kind: "missing" };
  return { kind: now >= reading.resetsAt ? "outOfDate" : "current", reading };
}
