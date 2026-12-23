import { track } from "@vercel/analytics/server";
import type { NextRequest } from "next/server";

/**
 * Server-side Vercel Web Analytics event. Only the headers Vercel needs to count it go along: never the cookie
 * (the session carries the lifter id). Props are primitives with no personal data (no username, ids or text).
 */
export function trackServer(event: string, request: NextRequest, props?: Record<string, string>) {
  const h = request.headers;
  const headers = { "user-agent": h.get("user-agent") ?? "", "x-forwarded-for": h.get("x-forwarded-for") ?? "", referer: h.get("referer") ?? "" };
  return track(event, props, { headers });
}
