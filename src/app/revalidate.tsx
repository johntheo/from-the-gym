"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

// Renders already shown in this tab. Showing one again means the page came from the client router's cache
// (staleTimes in next.config, or a hidden <Activity> kept by the router): it shows right away and the fresh
// version is fetched in the background. shortcut: in dev, Strict Mode's second effect run also refreshes once per load.
const shown = new Set<string>();

/** Put on a dynamic page with a `stamp` unique to each server render: coming back to the page revalidates it. */
export function Revalidate({ stamp }: { stamp: string }) {
  const router = useRouter();
  useEffect(() => {
    // refresh() is a transition: the cached page stays on screen (no Suspense fallback) until the new one is ready.
    if (shown.has(stamp)) router.refresh();
    else shown.add(stamp);
  }, [stamp, router]);
  return null;
}
