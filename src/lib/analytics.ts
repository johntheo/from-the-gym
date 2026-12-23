import { track } from "@vercel/analytics/server";
import { after, type NextRequest } from "next/server";

const CONTEXT = Symbol.for("@vercel/request-context");
type Holder = { [CONTEXT]?: { get?: () => Record<string, unknown> | undefined } };

/**
 * Server-side Vercel Web Analytics event, sent after the response (after()): a slow analytics endpoint never holds a
 * login or an Erase. Only the headers Vercel needs to count it go along: never the cookie (the session carries the
 * lifter id) nor a query string (the callback's has the OAuth code). Props are primitives with no personal data.
 */
export function trackServer(event: string, request: NextRequest, props?: Record<string, string>) {
  const h = request.headers;
  const headers = {
    "user-agent": h.get("user-agent") ?? "",
    "x-forwarded-for": h.get("x-forwarded-for") ?? "",
    referer: request.nextUrl.origin + request.nextUrl.pathname,
  };
  after(() => {
    // The lib sends the request context's url (query included) before the referer. It reads the context synchronously,
    // so it gets a copy without url for this call only.
    // shortcut: relies on @vercel/analytics/server 2.0.1 internals; recheck when the lib is upgraded.
    const holder = globalThis as Holder;
    const real = holder[CONTEXT];
    holder[CONTEXT] = { get: () => ({ ...real?.get?.(), url: undefined }) };
    try {
      return track(event, props, { headers });
    } finally {
      holder[CONTEXT] = real;
    }
  });
}
