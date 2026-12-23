import { and, desc, eq } from "drizzle-orm";
import { type NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { entries } from "@/db/schema";
import { getLifter } from "@/lib/hevy-oauth";
import { SESSION_COOKIE, verifySession } from "@/lib/session";
import { sendRecado } from "@/recados/recados";

// Each demo recado is an LLM call: one per lifter every 30 s.
const COOLDOWN_MS = 30_000;

// "Send me a recado now" (demo): no trigger, no daily limits; the lifter asked for it. JSON only, like /push/subscribe.
export async function POST(request: NextRequest) {
  const lifterId = verifySession(request.cookies.get(SESSION_COOKIE)?.value);
  const lifter = lifterId && (await getLifter(lifterId));
  if (!lifterId || !lifter) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  // Hevy refused the token: no recado of any kind until they reconnect (the home asks them to).
  if (lifter.tokenFailedAt) return NextResponse.json({ error: "reconnect hevy" }, { status: 409 });
  if (!request.headers.get("content-type")?.startsWith("application/json")) return NextResponse.json({ error: "json only" }, { status: 415 });
  const [last] = await db
    .select({ at: entries.createdAt })
    .from(entries)
    .where(and(eq(entries.lifterId, lifterId), eq(entries.kind, "note")))
    .orderBy(desc(entries.createdAt))
    .limit(1);
  if (last && Date.now() - last.at.getTime() < COOLDOWN_MS) return NextResponse.json({ error: "too soon" }, { status: 429 });
  const recado = await sendRecado(lifterId, "demo");
  if (!recado) return NextResponse.json({ error: "no facts yet" }, { status: 409 });
  return NextResponse.json({ text: recado.text, pushed: recado.pushed });
}
