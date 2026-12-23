import { type NextRequest, NextResponse } from "next/server";
import { markRead } from "@/lib/entry";
import { SESSION_COOKIE, verifySession } from "@/lib/session";

// POST /entries/read { ids }: notes the lifter saw for 2 s (or opened from the bell). Batched by the client; on
// pagehide it comes as a sendBeacon, whose body may be text/plain, so the type isn't checked: the body must parse.
export async function POST(request: NextRequest) {
  const lifterId = verifySession(request.cookies.get(SESSION_COOKIE)?.value);
  if (!lifterId) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const body = (await request.json().catch(() => null)) as { ids?: unknown } | null;
  if (!Array.isArray(body?.ids)) return NextResponse.json({ error: "ids" }, { status: 400 });
  await markRead(lifterId, body.ids);
  return new NextResponse(null, { status: 204 });
}
