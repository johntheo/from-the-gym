import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { entries } from "@/db/schema";
import { verifySession } from "@/lib/session";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The entry if it belongs to the lifter in this session cookie, or null. */
export async function lifterEntry(sessionCookie: string | undefined, id: string) {
  const lifterId = verifySession(sessionCookie);
  if (!lifterId || !UUID.test(id)) return null;
  const [entry] = await db
    .select({ id: entries.id, text: entries.text, character: entries.character, createdAt: entries.createdAt, workoutId: entries.workoutId, attachedAt: entries.attachedAt, attachPendingMedia: entries.attachPendingMedia })
    .from(entries)
    .where(and(eq(entries.id, id), eq(entries.lifterId, lifterId)))
    .limit(1);
  return entry ?? null;
}
