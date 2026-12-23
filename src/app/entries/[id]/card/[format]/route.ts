import type { NextRequest } from "next/server";
import { FORMATS, type CardFormat, cardImage } from "@/cards/card";
import { cardFileName } from "@/cards/file-name";
import { lifterEntry } from "@/lib/entry";
import { SESSION_COOKIE } from "@/lib/session";
import { TZ_COOKIE } from "@/lib/zone";

// GET /entries/:id/card/1x1 (Hevy) or /9x16 (stories): the saved diary page as a PNG. Only its own lifter can see it; a recado has no card.
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string; format: string }> }) {
  const { id, format } = await params;
  if (!FORMATS.includes(format as CardFormat)) return new Response("Not found", { status: 404 });
  const entry = await lifterEntry(request.cookies.get(SESSION_COOKIE)?.value, id, request.cookies.get(TZ_COOKIE)?.value);
  if (!entry) return new Response("Not found", { status: 404 });

  return cardImage(entry, format as CardFormat, {
    // no-store: after Erase the card must be gone, not served from the browser cache.
    "cache-control": "private, no-store",
    "content-disposition": `inline; filename="${cardFileName(entry, format)}"`,
  });
}
