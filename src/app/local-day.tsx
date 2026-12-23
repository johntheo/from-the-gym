import { dayLabel } from "@/lib/zone";

/** The page's day in the lifter's zone (push ?? tz cookie ?? UTC, src/lib/zone), the same day the card shows. Server-rendered: no swap on hydration. */
export function LocalDay({ date, timeZone }: { date: Date; timeZone?: string }) {
  return <time dateTime={date.toISOString()}>{dayLabel(date, timeZone)}</time>;
}
