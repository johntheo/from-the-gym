import { type NextRequest, NextResponse } from "next/server";
import { lifterEntry } from "@/lib/entry";
import { SESSION_COOKIE } from "@/lib/session";

// With Cache Components the page's notFound() runs after the shell is sent, so it answers HTTP 200.
// Checking here, before rendering, serves the prerendered not-found page, which keeps its 404.
export async function proxy(req: NextRequest) {
  const id = req.nextUrl.pathname.split("/")[2];
  if (await lifterEntry(req.cookies.get(SESSION_COOKIE)?.value, id)) return;
  return NextResponse.rewrite(new URL("/_not-found", req.url));
}

export const config = { matcher: "/entries/:id" };
