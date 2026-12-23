import { dayKey } from "@/lib/days";
import { noteAt, validZone, type Timed } from "@/lib/zone";

/** The card's download name, unique per entry: the day of its event (noteAt) in the lifter's zone and the start of its id. */
export const cardFileName = (entry: Timed & { id: string; timeZone?: string }, format: string) =>
  `from-the-gym-${dayKey(noteAt(entry), validZone(entry.timeZone))}-${entry.id.slice(0, 8)}-${format}.png`;
