import { and, count, eq, sql } from "drizzle-orm";
import { castFacts, FEW_WORKOUTS, logbook } from "@/cast/casting";
import { db } from "@/db";
import { entries, workouts } from "@/db/schema";
import { extractFacts, type FactsInput } from "@/facts/facts";
import { januaryGhost } from "@/facts/personas/january-ghost";
import { byDay } from "@/lib/days";
import { pageStart } from "@/lib/entry";
import { fallbackText } from "@/writer/writer";

export function logbookCastings(input: FactsInput) {
  if (!input.workouts.length) return [];
  const picked = logbook(castFacts(extractFacts(input), input.templates));
  return input.workouts.length <= FEW_WORKOUTS ? picked.slice(0, 2) : picked;
}

/** Example diary (January Ghost), ready-made text only: no LLM call per visitor. */
export function exampleLogbook() {
  const facts = extractFacts(januaryGhost);
  return logbookCastings(januaryGhost).map((c) => ({ ...c, text: fallbackText(c, facts, "entry"), source: "fallback" as const }));
}

/** A day of the diary: the day's notes, newest day first. A workout page carries its workout's title and start. */
export type DiaryDay = Awaited<ReturnType<typeof diaryFeed>>["days"][number];

/** The diary shows the newest this many days with notes; "Earlier days" adds as many again. */
export const FEED_DAYS = 30;

/**
 * The lifter's diary by day (src/lib/days.ts): the newest `days` days that have notes, all of each.
 * Days with notes, not calendar days: a lifter whose last workouts are months old still sees them. `more`: older days exist.
 * A note's day is its noteAt (workout start for a page, else when it was left) in `timeZone` (lifterZone), the zone its
 * time shows in: the stored entries.day can be another zone's (QA 57). A page whose workout is gone keeps its stored day (QA 58).
 */
export async function diaryFeed(lifterId: string, timeZone: string, days = FEED_DAYS) {
  const mine = eq(entries.lifterId, lifterId);
  const workout = and(eq(workouts.lifterId, entries.lifterId), eq(workouts.id, entries.workoutId));
  const at = sql`case when ${entries.kind} = 'note' then ${entries.createdAt} else ${pageStart(timeZone)} end`;
  const day = sql<string>`to_char(${at} at time zone ${timeZone}, 'YYYY-MM-DD')`;
  // "1": the selected day; repeating `day` here would bind new params, which DISTINCT rejects.
  const shown = await db.selectDistinct({ day }).from(entries).leftJoin(workouts, workout).where(mine).orderBy(sql`1 desc`).limit(days + 1);
  if (!shown.length) return { days: [], more: false };
  const from = shown.slice(0, days).at(-1)!.day;
  const rows = await db
    .select({
      id: entries.id, kind: entries.kind, character: entries.character, role: entries.role, text: entries.text,
      createdAt: entries.createdAt, day, readAt: entries.readAt,
      workoutId: entries.workoutId, attachedAt: entries.attachedAt, attachPendingMedia: entries.attachPendingMedia,
      // Shown to the lifter only, never sent to the LLM.
      title: sql<string | null>`${workouts.data}->>'title'`, startTime: pageStart(timeZone),
    })
    .from(entries)
    .leftJoin(workouts, workout)
    .where(and(mine, sql`${day} >= ${from}`));
  return { days: byDay(rows), more: shown.length > days };
}

/** How many workouts the cache holds: 0 shows the empty diary. */
export async function workoutCount(lifterId: string): Promise<number> {
  const [{ n }] = await db.select({ n: count() }).from(workouts).where(eq(workouts.lifterId, lifterId));
  return n;
}
