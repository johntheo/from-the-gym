import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { entries, pushSubscriptions } from "@/db/schema";
import { verifySession } from "@/lib/session";
import { validZone } from "@/lib/zone";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const pushZone = (lifterId: string) =>
  sql<string | null>`(select ${pushSubscriptions.timeZone} from ${pushSubscriptions} where ${pushSubscriptions.lifterId} = ${lifterId} limit 1)`;

/** The lifter's zone for dates: the one saved with their push (same as the recados), else the browser's tz cookie, else UTC. */
export async function lifterZone(lifterId: string, cookieZone?: string): Promise<string> {
  const [row] = await db.select({ zone: pushSubscriptions.timeZone }).from(pushSubscriptions).where(eq(pushSubscriptions.lifterId, lifterId)).limit(1);
  return validZone(row?.zone, cookieZone);
}

/**
 * The diary page if it belongs to the lifter in this session cookie, or null. A recado (kind "note") has no page or card.
 * `timeZone`: see lifterZone; `cookieZone` is the browser's tz cookie.
 */
export async function lifterEntry(sessionCookie: string | undefined, id: string, cookieZone?: string) {
  const lifterId = verifySession(sessionCookie);
  if (!lifterId || !UUID.test(id)) return null;
  const [entry] = await db
    .select({
      id: entries.id, text: entries.text, character: entries.character, role: entries.role, createdAt: entries.createdAt,
      workoutId: entries.workoutId, attachedAt: entries.attachedAt, attachPendingMedia: entries.attachPendingMedia,
      pushZone: pushZone(lifterId),
    })
    .from(entries)
    .where(and(eq(entries.id, id), eq(entries.lifterId, lifterId), eq(entries.kind, "entry")))
    .limit(1);
  if (!entry) return null;
  const { pushZone: zone, ...rest } = entry;
  return { ...rest, timeZone: validZone(zone, cookieZone) };
}
