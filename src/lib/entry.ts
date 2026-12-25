import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { entries, lifters, pushSubscriptions, workouts } from "@/db/schema";
import { verifySession } from "@/lib/session";
import { validZone } from "@/lib/zone";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const pushZone = (lifterId: string) =>
  sql<string | null>`(select ${pushSubscriptions.timeZone} from ${pushSubscriptions} where ${pushSubscriptions.lifterId} = ${lifterId} limit 1)`;

/**
 * The lifter's zone for dates: the one saved with their push (same as the recados), else the browser's tz cookie
 * (from this request, or saved by the last home visit when there's no request), else UTC.
 */
export async function lifterZone(lifterId: string, cookieZone?: string): Promise<string> {
  const [row] = await db.select({ zone: pushZone(lifterId), saved: lifters.timeZone }).from(lifters).where(eq(lifters.id, lifterId));
  return validZone(row?.zone, cookieZone, row?.saved);
}

/**
 * The first visit with the browser's zone (tz cookie) of a lifter with no zone saved and no push: saves it, and moves
 * their notes to their days in it (the 0010 migration dated them in UTC; a page written with no zone known did too).
 * One statement, so a second visit at once finds the zone saved and does nothing. Later visits: markSeen keeps it fresh.
 */
export async function adoptZone(lifterId: string, zone: string): Promise<void> {
  await db.execute(sql`
    with l as (
      update ${lifters} set time_zone = ${zone}
      where id = ${lifterId} and time_zone is null and not exists (select 1 from ${pushSubscriptions} p where p.lifter_id = ${lifterId})
      returning id
    )
    update ${entries} e set day = (
      coalesce((select w.start_time from ${workouts} w where w.lifter_id = e.lifter_id and w.id = e.workout_id), e.created_at) at time zone ${zone}
    )::date
    from l where e.lifter_id = l.id`);
}

/**
 * A page's workout start, the time its card and the feed show (noteAt). Its workout deleted in Hevy: the time it was
 * written, on the day stored with it, so it stays on that day and never jumps to the day it was written (QA 58).
 * Capped at when it was written: the stored day can be another zone's, ahead of `timeZone`, and a page is never about
 * a moment after it was written (QA 59).
 */
export const pageStart = (timeZone: string) =>
  sql<Date>`coalesce(${workouts.startTime}, least(${entries.createdAt}, (${entries.day} + (${entries.createdAt} at time zone ${timeZone})::time) at time zone ${timeZone}))`.mapWith(
    workouts.startTime,
  );

/**
 * The diary page or recado (kind "note") if it belongs to the lifter in this session cookie, or null.
 * `timeZone`: see lifterZone; `cookieZone` is the browser's tz cookie.
 */
export async function lifterEntry(sessionCookie: string | undefined, id: string, cookieZone?: string) {
  const lifterId = verifySession(sessionCookie);
  if (!lifterId || !UUID.test(id)) return null;
  // The feed's zone, so the page, card and file name always say the feed's day and time (QA 57).
  const timeZone = await lifterZone(lifterId, cookieZone);
  const [entry] = await db
    .select({
      id: entries.id, lifterId: entries.lifterId, kind: entries.kind, text: entries.text, character: entries.character, role: entries.role, createdAt: entries.createdAt,
      workoutId: entries.workoutId, attachedAt: entries.attachedAt, attachPendingMedia: entries.attachPendingMedia,
      // The workout's title and start: the card's meta line (noteMeta), never sent to the LLM.
      title: sql<string | null>`${workouts.data}->>'title'`, startTime: pageStart(timeZone),
    })
    .from(entries)
    .leftJoin(workouts, and(eq(workouts.lifterId, entries.lifterId), eq(workouts.id, entries.workoutId)))
    .where(and(eq(entries.id, id), eq(entries.lifterId, lifterId)))
    .limit(1);
  return entry ? { ...entry, timeZone } : null;
}

/** Most ids one read request takes: a screenful of notes, batched by the client. */
export const READ_MAX = 50;

/** Marks the lifter's notes as read (`ids`, only the valid ones; all when omitted). Someone else's id changes nothing. */
export async function markRead(lifterId: string, ids?: unknown[]): Promise<void> {
  const valid = ids?.filter((id): id is string => typeof id === "string" && UUID.test(id)).slice(0, READ_MAX);
  if (valid && !valid.length) return;
  await db
    .update(entries)
    .set({ readAt: new Date() })
    .where(and(eq(entries.lifterId, lifterId), isNull(entries.readAt), valid && inArray(entries.id, valid)));
}
