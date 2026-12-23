"use client";

import { useSyncExternalStore } from "react";

// Same short form as dayLabel in logbook-view ("Mon, Nov 30"); that one is UTC, for the server and the card.
const day = (d: Date, timeZone?: string) => d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone });
const noop = () => () => {};

/**
 * The day in the lifter's own zone. The server renders in UTC (a page written at 23:30 UTC is already "tomorrow"
 * there); hydration starts from that and React then renders the browser's zone.
 */
export function LocalDay({ date }: { date: Date }) {
  const label = useSyncExternalStore(noop, () => day(date), () => day(date, "UTC"));
  return <time dateTime={date.toISOString()}>{label}</time>;
}
