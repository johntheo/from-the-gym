import { and, eq } from "drizzle-orm";
import type { NextRequest } from "next/server";
import { FORMATS, type CardFormat, cardImage } from "@/cards/card";
import { cardFileName } from "@/cards/file-name";
import { db } from "@/db";
import { entries } from "@/db/schema";
import { SESSION_COOKIE, verifySession } from "@/lib/session";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// GET /entries/:id/card/1x1 (Hevy) or /9x16 (stories): the saved entry as a PNG. Only its own lifter can see it.
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string; format: string }> }) {
  const { id, format } = await params;
  const lifterId = verifySession(request.cookies.get(SESSION_COOKIE)?.value);
  if (!lifterId || !UUID.test(id) || !FORMATS.includes(format as CardFormat)) return new Response("Not found", { status: 404 });

  const [entry] = await db.select().from(entries).where(and(eq(entries.id, id), eq(entries.lifterId, lifterId))).limit(1);
  if (!entry) return new Response("Not found", { status: 404 });

  return cardImage(entry, format as CardFormat, {
    // no-store: after Erase the card must be gone, not served from the browser cache.
    "cache-control": "private, no-store",
    "content-disposition": `inline; filename="${cardFileName(entry, format)}"`,
  });
}
