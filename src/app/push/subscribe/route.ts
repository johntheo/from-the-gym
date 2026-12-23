import { type NextRequest, NextResponse } from "next/server";
import { getLifter } from "@/lib/hevy-oauth";
import { SESSION_COOKIE, verifySession } from "@/lib/session";
import { checkSubscription, saveSubscription, type Subscription } from "@/recados/recados";

// "Let your gym text you": saves this browser's push subscription and time zone. JSON only, so a cross-site form can't post here.
export async function POST(request: NextRequest) {
  const lifterId = verifySession(request.cookies.get(SESSION_COOKIE)?.value);
  if (!lifterId || !(await getLifter(lifterId))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (!request.headers.get("content-type")?.startsWith("application/json")) return NextResponse.json({ error: "json only" }, { status: 415 });
  const body = await request.json().catch(() => null);
  const problem = checkSubscription(body?.subscription, body?.timeZone);
  if (problem) return NextResponse.json({ error: problem }, { status: 400 });
  await saveSubscription(lifterId, body.subscription as Subscription, body.timeZone);
  return NextResponse.json({ ok: true });
}
