"use client";

import { Analytics as VercelAnalytics, type BeforeSendEvent } from "@vercel/analytics/next";

/** No query (?since=, ?error=, ?erased=) and no entry ids: every URL that goes to analytics is a route, not a lifter. */
export function cleanEvent(event: BeforeSendEvent): BeforeSendEvent {
  const url = new URL(event.url);
  return { ...event, url: url.origin + url.pathname.replace(/^\/entries\/[^/]+/, "/entries/[id]") };
}

export const Analytics = () => <VercelAnalytics beforeSend={cleanEvent} />;
