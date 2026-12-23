"use client";

import { useRouter } from "next/navigation";
import { useEffect, useLayoutEffect } from "react";

// Renders already shown in this tab. Showing one again means the page came from the client router's cache
// (staleTimes in next.config, or a hidden <Activity> kept by the router): it shows right away and the fresh
// version is fetched in the background. shortcut: in dev, Strict Mode's second effect run also refreshes once per load.
const shown = new Set<string>();

const cookieVersion = () => document.cookie.match(/(?:^|; )ftg_v=([^;]*)/)?.[1] ?? ""; // VERSION_COOKIE in lib/session

/**
 * Put on a dynamic page with a `stamp` unique to each server render: coming back to the page revalidates it.
 * `version`: the ftg_v cookie at render. If it changed since (connect, erase or disconnect), the cached page belongs to
 * data that's gone: nothing shows until the fresh one is in (QA 50).
 */
export function Revalidate({ stamp, version }: { stamp: string; version: string }) {
  const router = useRouter();
  // Before paint, so not even a frame of the old notes.
  useLayoutEffect(() => {
    const stale = cookieVersion() !== version;
    const html = document.documentElement;
    html.classList.toggle("stale", stale);
    // For STALE_SCRIPT (lib/session): the next Back to the home compares the cookie with this, before any paint.
    if (!stale) html.dataset.v = version;
    if (stale) router.refresh();
    // The fresh render may not have this component (logged out after a disconnect): unmounting shows the page again.
    return () => void document.documentElement.classList.remove("stale");
  }, [version, stamp, router]);
  useEffect(() => {
    // refresh() is a transition: the cached page stays on screen (no Suspense fallback) until the new one is ready.
    if (shown.has(stamp)) router.refresh();
    else shown.add(stamp);
  }, [stamp, router]);
  return null;
}
