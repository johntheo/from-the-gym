import { type NextRequest, NextResponse } from "next/server";
import { markRead } from "@/lib/entry";
import { SESSION_COOKIE, verifySession } from "@/lib/session";

// POST /entries/read-all: "Mark all as read" on the bell's sheet.
export async function POST(request: NextRequest) {
  const lifterId = verifySession(request.cookies.get(SESSION_COOKIE)?.value);
  if (!lifterId) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  await markRead(lifterId);
  return new NextResponse(null, { status: 204 });
}
