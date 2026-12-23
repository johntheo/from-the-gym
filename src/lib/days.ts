// The diary by day: pure date and grouping rules, safe on the client. A day is "YYYY-MM-DD" in the lifter's zone.

/** At most this many notes a day: the workout notes first, then recados. */
export const MAX_PER_DAY = 3;
/** First login: today plus this many past days with a workout. */
export const FIRST_DAYS = 5;

const DAY_MS = 86_400_000;

/** "2026-12-23": the day `d` falls on in `timeZone`. */
export const dayKey = (d: Date, timeZone: string) => new Intl.DateTimeFormat("en-CA", { timeZone }).format(d);

/** Noon UTC of the day: formatting it in UTC always gives that day back. */
const noon = (day: string) => new Date(`${day}T12:00:00Z`);

/** "Today", "Yesterday", then "Thu, Dec 17", against `now` in the lifter's zone. */
export function dayHeading(day: string, now: Date, timeZone: string): string {
  const today = dayKey(now, timeZone);
  if (day === today) return "Today";
  if (day === dayKey(new Date(noon(today).getTime() - DAY_MS), "UTC")) return "Yesterday";
  return noon(day).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
}

/** "today" or "Thursday": what a pending day says it's still writing about. */
export const writingAbout = (day: string, now: Date, timeZone: string) =>
  day === dayKey(now, timeZone) ? "today" : noon(day).toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" });

type Dated = { day: string; kind: "entry" | "note"; createdAt: Date };

/**
 * Notes grouped by day, newest day first; in a day the workout notes come first, then recados, by time. All of them:
 * saving caps a day at MAX_PER_DAY, but days from before the cap counted every kind can have more, and a hidden note
 * would be out of reach of the bell and of its push link (QA 53).
 */
export function byDay<T extends Dated>(rows: T[]): { day: string; notes: T[] }[] {
  const days = new Map<string, T[]>();
  for (const r of rows) days.set(r.day, [...(days.get(r.day) ?? []), r]);
  return [...days.entries()]
    .sort(([a], [b]) => (a < b ? 1 : -1))
    .map(([day, notes]) => ({
      day,
      notes: notes
        .sort((a, b) => (a.kind === b.kind ? a.createdAt.getTime() - b.createdAt.getTime() : a.kind === "entry" ? -1 : 1)),
    }));
}

export type PlannedDay = { day: string; workoutId?: string };

/**
 * The first diary: today (a page about today's newest workout, else a recado) and the last FIRST_DAYS other days with a
 * workout, each about its newest workout. Newest first, the order they're written in. No workouts: nothing.
 */
export function firstDays(workouts: { id: string; startTime: Date }[], now: Date, timeZone: string): PlannedDay[] {
  if (!workouts.length) return [];
  const newest = new Map<string, { id: string; startTime: Date }>();
  for (const w of workouts) {
    const day = dayKey(w.startTime, timeZone);
    const seen = newest.get(day);
    if (!seen || w.startTime > seen.startTime) newest.set(day, w);
  }
  const today = dayKey(now, timeZone);
  const past = [...newest.keys()].filter((d) => d < today).sort().reverse().slice(0, FIRST_DAYS);
  const todays = newest.get(today);
  return [todays ? { day: today, workoutId: todays.id } : { day: today }, ...past.map((day) => ({ day, workoutId: newest.get(day)!.id }))];
}
