import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { entries, lifters, pushSubscriptions } from "@/db/schema";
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
 * The diary page or recado (kind "note") if it belongs to the lifter in this session cookie, or null.
 * `timeZone`: see lifterZone; `cookieZone` is the browser's tz cookie.
 */
export async function lifterEntry(sessionCookie: string | undefined, id: string, cookieZone?: string) {
  const lifterId = verifySession(sessionCookie);
  if (!lifterId || !UUID.test(id)) return null;
  const [entry] = await db
    .select({
      id: entries.id, kind: entries.kind, text: entries.text, character: entries.character, role: entries.role, createdAt: entries.createdAt,
      workoutId: entries.workoutId, attachedAt: entries.attachedAt, attachPendingMedia: entries.attachPendingMedia,
      pushZone: pushZone(lifterId),
    })
    .from(entries)
    .where(and(eq(entries.id, id), eq(entries.lifterId, lifterId)))
    .limit(1);
  if (!entry) return null;
  const { pushZone: zone, ...rest } = entry;
  return { ...rest, timeZone: validZone(zone, cookieZone) };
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
