import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { entries, pushSubscriptions } from "@/db/schema";
import { verifySession } from "@/lib/session";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The diary page if it belongs to the lifter in this session cookie, or null. A recado (kind "note") has no page or card.
 * `timeZone`: the one saved with their push subscription (same as the recados), for the date; UTC without one.
 */
export async function lifterEntry(sessionCookie: string | undefined, id: string) {
  const lifterId = verifySession(sessionCookie);
  if (!lifterId || !UUID.test(id)) return null;
  const [entry] = await db
    .select({
      id: entries.id, text: entries.text, character: entries.character, role: entries.role, createdAt: entries.createdAt,
      workoutId: entries.workoutId, attachedAt: entries.attachedAt, attachPendingMedia: entries.attachPendingMedia,
      timeZone: sql<string>`coalesce((select ${pushSubscriptions.timeZone} from ${pushSubscriptions} where ${pushSubscriptions.lifterId} = ${lifterId} limit 1), 'UTC')`,
    })
    .from(entries)
    .where(and(eq(entries.id, id), eq(entries.lifterId, lifterId), eq(entries.kind, "entry")))
    .limit(1);
  return entry ?? null;
}
