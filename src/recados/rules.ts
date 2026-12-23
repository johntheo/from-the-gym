// When the gym texts the lifter. Pure functions: workout start times and recados already sent in, decision out.
// `timeZone` is the browser's IANA zone, saved with the push subscription.

const DAY_MS = 86_400_000;
const MIN_GAP_DAYS = 4;
const HABIT_WEEKS = 4; // look back this many same weekdays…
const HABIT_MIN = 3; // …and the lifter trained on at least this many
const PER_WEEK = 3;
const QUIET_FROM = 22;
const QUIET_UNTIL = 8;

export type Trigger = "vanished" | "habitual";

const localDate = (d: Date, timeZone: string) => new Intl.DateTimeFormat("en-CA", { timeZone }).format(d); // YYYY-MM-DD
const localHour = (d: Date, timeZone: string) =>
  Number(new Intl.DateTimeFormat("en-GB", { timeZone, hour: "numeric", hourCycle: "h23" }).format(d));

/** Sumiço: no workout for 2× the lifter's median interval between workouts, at least 4 days. */
export function vanished(starts: Date[], now: Date): boolean {
  if (!starts.length) return false;
  const times = starts.map((d) => d.getTime()).sort((a, b) => a - b);
  const gaps = times.slice(1).map((t, i) => t - times[i]).sort((a, b) => a - b);
  const median = gaps.length ? (gaps[(gaps.length - 1) >> 1] + gaps[gaps.length >> 1]) / 2 : 0;
  return now.getTime() - times.at(-1)! >= Math.max(MIN_GAP_DAYS * DAY_MS, 2 * median);
}

/** Dia habitual: trained on this weekday in 3 of the last 4 weeks, and not yet today. */
export function habitualDay(starts: Date[], now: Date, timeZone: string): boolean {
  const trained = new Set(starts.map((d) => localDate(d, timeZone)));
  if (trained.has(localDate(now, timeZone))) return false;
  let weeks = 0;
  for (let w = 1; w <= HABIT_WEEKS; w++) if (trained.has(localDate(new Date(now.getTime() - w * 7 * DAY_MS), timeZone))) weeks++;
  return weeks >= HABIT_MIN;
}

export function trigger(starts: Date[], now: Date, timeZone: string): Trigger | null {
  if (vanished(starts, now)) return "vanished";
  if (habitualDay(starts, now, timeZone)) return "habitual";
  return null;
}

/** Limits: at most 1 recado per local day and 3 per 7 days, never from 22h to 8h local. */
export function canSend(sent: Date[], now: Date, timeZone: string): boolean {
  const hour = localHour(now, timeZone);
  if (hour >= QUIET_FROM || hour < QUIET_UNTIL) return false;
  const today = localDate(now, timeZone);
  if (sent.some((d) => localDate(d, timeZone) === today)) return false;
  return sent.filter((d) => now.getTime() - d.getTime() < 7 * DAY_MS).length < PER_WEEK;
}
