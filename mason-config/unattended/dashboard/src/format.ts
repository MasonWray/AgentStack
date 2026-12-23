const time = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });
const dayAndTime = new Intl.DateTimeFormat(undefined, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

export const timeOfDay = (at: number) => time.format(at);

/** A local time, with the day when it isn't today. */
export const clock = (at: number, now: number) =>
  (new Date(at).toDateString() === new Date(now).toDateString() ? time : dayAndTime).format(at);

export const exactTime = (at: number) => new Date(at).toLocaleString();

export function duration(ms: number): string {
  const minutes = Math.floor(Math.max(0, ms) / 60_000);
  if (minutes < 1) return "less than a minute";
  if (minutes < 60) return `${minutes} min`;
  const [hours, rest] = [Math.floor(minutes / 60), minutes % 60];
  return rest ? `${hours} h ${rest} min` : `${hours} h`;
}

export const ago = (at: number, now: number) => (now - at < 60_000 ? "just now" : `${duration(now - at)} ago`);

export const count = (number: number, one: string, many = `${one}s`) =>
  `${number.toLocaleString()} ${number === 1 ? one : many}`;
