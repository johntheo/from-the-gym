"use client";

import { useEffect, useState } from "react";

// Same short form as dayLabel in logbook-view ("Mon, Nov 30"); that one is UTC, for the server and the card.
const day = (d: Date, timeZone?: string) => d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone });

/**
 * The day in the lifter's own zone. The server renders in UTC (a page written at 23:30 UTC is already "tomorrow"
 * there), so the browser swaps in its own zone after hydration.
 */
export function LocalDay({ date }: { date: Date }) {
  const [label, setLabel] = useState(() => day(date, "UTC"));
  useEffect(() => setLabel(day(date)), [date]);
  return <time dateTime={date.toISOString()}>{label}</time>;
}
