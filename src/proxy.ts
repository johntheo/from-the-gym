import { type NextRequest, NextResponse } from "next/server";
import { lifterEntry } from "@/lib/entry";
import { SESSION_COOKIE } from "@/lib/session";

/**
 * CSRF: a POST or DELETE from another site's page carries its Origin (or Referer). Anything but our own host is refused.
 * Neither header (curl, old clients) passes: without a browser there's no lifter's cookie to ride on.
 */
function crossSite(req: NextRequest) {
  const source = req.headers.get("origin") ?? req.headers.get("referer");
  if (!source) return false;
  const host = (req.headers.get("x-forwarded-host") ?? req.headers.get("host"))?.split(",")[0].trim();
  try {
    return new URL(source).host !== host;
  } catch {
    return true; // "null": a sandboxed frame or a no-referrer page.
  }
}

export async function proxy(req: NextRequest) {
  if (req.method !== "GET" && req.method !== "HEAD") return crossSite(req) ? new NextResponse("Forbidden", { status: 403 }) : undefined;
  // With Cache Components the page's notFound() runs after the shell is sent, so it answers HTTP 200.
  // Checking here, before rendering, serves the prerendered not-found page, which keeps its 404.
  const [, first, id, rest] = req.nextUrl.pathname.split("/");
  if (first !== "entries" || rest !== undefined) return;
  if (await lifterEntry(req.cookies.get(SESSION_COOKIE)?.value, id)) return;
  return NextResponse.rewrite(new URL("/_not-found", req.url));
}

// Every route that changes something for the session's lifter. Not the Hevy webhook: no cookie, its signature is checked.
export const config = { matcher: ["/entries/:path*", "/erase", "/oauth/disconnect", "/push/:path*"] };
