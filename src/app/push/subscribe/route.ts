import { eq } from "drizzle-orm";
import { type NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { pushSubscriptions } from "@/db/schema";
import { getLifter } from "@/lib/hevy-oauth";
import { SESSION_COOKIE, verifySession } from "@/lib/session";
import { checkSubscription, removeSubscription, saveSubscription, type Subscription } from "@/recados/recados";

// "Let your gym text you": saves this browser's push subscription and time zone. JSON only, so a cross-site form can't post here.
const sessionLifter = async (request: NextRequest) => {
  const lifterId = verifySession(request.cookies.get(SESSION_COOKIE)?.value);
  return lifterId && (await getLifter(lifterId)) ? lifterId : null;
};
const unauthorized = () => NextResponse.json({ error: "unauthorized" }, { status: 401 });

// Same rules for POST and DELETE: a live session and a JSON body. Returns the lifter and the body, or the error response.
async function read(request: NextRequest) {
  const lifterId = await sessionLifter(request);
  if (!lifterId) return unauthorized();
  if (!request.headers.get("content-type")?.startsWith("application/json")) return NextResponse.json({ error: "json only" }, { status: 415 });
  return { lifterId, body: await request.json().catch(() => null) };
}

export async function POST(request: NextRequest) {
  const r = await read(request);
  if (r instanceof NextResponse) return r;
  const { lifterId, body } = r;
  const problem = checkSubscription(body?.subscription, body?.timeZone);
  if (problem) return NextResponse.json({ error: problem }, { status: 400 });
  if (!(await saveSubscription(lifterId, body.subscription as Subscription, body.timeZone))) return NextResponse.json({ error: "endpoint taken" }, { status: 409 });
  return NextResponse.json({ ok: true });
}

// "Stop the texts": the browser unsubscribes itself, then tells us to forget the endpoint.
export async function DELETE(request: NextRequest) {
  const r = await read(request);
  if (r instanceof NextResponse) return r;
  if (typeof r.body?.endpoint !== "string") return NextResponse.json({ error: "missing endpoint" }, { status: 400 });
  await removeSubscription(r.lifterId, r.body.endpoint);
  return NextResponse.json({ ok: true });
}

// Does the server still text this browser? "off" after the push service gave up (404/410) or an Erase: the browser
// should drop its subscription and show the way back on. "other": another lifter's endpoint, not ours to drop.
export async function GET(request: NextRequest) {
  const lifterId = await sessionLifter(request);
  if (!lifterId) return unauthorized();
  const endpoint = request.nextUrl.searchParams.get("endpoint") ?? "";
  const [row] = await db.select({ lifterId: pushSubscriptions.lifterId }).from(pushSubscriptions).where(eq(pushSubscriptions.endpoint, endpoint));
  return NextResponse.json({ state: !row ? "off" : row.lifterId === lifterId ? "on" : "other" });
}
