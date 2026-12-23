"use client";

import { Analytics as VercelAnalytics, type BeforeSendEvent } from "@vercel/analytics/react";
import { usePathname } from "next/navigation";
import { Suspense } from "react";

/** Entry ids out of a path: /entries/<anything> is the route /entries/[id], even on a 404 that has no params. */
export const cleanPath = (path: string) => path.replace(/^\/entries\/[^/]+/, "/entries/[id]");

/** No query (?since=, ?error=, ?erased=) and no entry ids: every URL that goes to analytics is a route, not a lifter. */
export function cleanEvent(event: BeforeSendEvent): BeforeSendEvent {
  const url = new URL(event.url);
  return { ...event, url: url.origin + cleanPath(url.pathname) };
}

// What @vercel/analytics/next does, but route and path (the pageview's dp and p) come from the path too: the Next
// wrapper reads params, and a 404 has none, so /entries/<id> went out raw.
function Tracked() {
  const path = cleanPath(usePathname());
  return (
    <VercelAnalytics
      framework="next"
      beforeSend={cleanEvent}
      route={path}
      path={path}
      basePath={process.env.NEXT_PUBLIC_VERCEL_OBSERVABILITY_BASEPATH}
      configString={process.env.NEXT_PUBLIC_VERCEL_OBSERVABILITY_CLIENT_CONFIG}
    />
  );
}

export const Analytics = () => (
  <Suspense fallback={null}>
    <Tracked />
  </Suspense>
);
