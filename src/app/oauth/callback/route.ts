import { timingSafeEqual } from "node:crypto";
import { type NextRequest, NextResponse } from "next/server";
import { trackServer } from "@/lib/analytics";
import { connectLifter } from "@/lib/hevy-oauth";
import { newVersion, SESSION_COOKIE, STATE_COOKIE, signSession } from "@/lib/session";

function sameState(a: string | null, b: string | undefined) {
  if (!a || !b || a.length !== b.length) return false;
  return timingSafeEqual(Buffer.from(a), Buffer.from(b));
}

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const home = new URL("/", request.url);
  const fail = (reason: string) => {
    trackServer("hevy_connect_failed", request, { reason });
    home.searchParams.set("error", reason);
    const res = NextResponse.redirect(home);
    res.cookies.delete({ name: STATE_COOKIE, path: "/oauth" });
    return res;
  };

  if (!sameState(params.get("state"), request.cookies.get(STATE_COOKIE)?.value)) return fail("state");
  const code = params.get("code");
  if (!code) return fail(params.get("error") === "access_denied" ? "denied" : "hevy");

  let lifterId: string;
  try {
    lifterId = await connectLifter(code);
  } catch (err) {
    console.error("oauth callback: falha ao trocar o code", err);
    return fail("hevy");
  }

  trackServer("hevy_connected", request);
  const res = NextResponse.redirect(home);
  res.cookies.delete({ name: STATE_COOKIE, path: "/oauth" });
  res.cookies.set(SESSION_COOKIE, signSession(lifterId), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 60 * 60 * 24 * 365,
    path: "/",
  });
  newVersion(res);
  return res;
}
