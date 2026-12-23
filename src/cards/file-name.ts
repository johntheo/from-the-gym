import { noteAt, type Timed } from "@/lib/zone";

/** The card's download name, unique per entry: the UTC date of its event (noteAt) and the start of its id. */
export const cardFileName = (entry: Timed & { id: string }, format: string) =>
  `from-the-gym-${noteAt(entry).toISOString().slice(0, 10)}-${entry.id.slice(0, 8)}-${format}.png`;
