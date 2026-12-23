import { type NextRequest, NextResponse } from "next/server";
import { trackServer } from "@/lib/analytics";
import { deleteLifter } from "@/lib/hevy-oauth";
import { newVersion, SESSION_COOKIE, verifySession } from "@/lib/session";

// POST (formulário na home), nunca GET: um link ou prefetch não pode apagar a conta.
export async function POST(request: NextRequest) {
  const lifterId = verifySession(request.cookies.get(SESSION_COOKIE)?.value);
  if (lifterId) {
    await deleteLifter(lifterId);
    trackServer("hevy_disconnect", request);
  }
  const res = NextResponse.redirect(new URL("/", request.url), 303);
  res.cookies.delete(SESSION_COOKIE);
  newVersion(res);
  return res;
}
