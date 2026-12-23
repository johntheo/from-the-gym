// When this browser last read the recados on /notes: a cookie the page sets, so no schema change (QA 41).
// Client-safe: /notes sets it from the browser.
export const NOTES_READ_COOKIE = "ftg_notes_read";

/** Recados after this are "new": the latest of the given moments (ms or Date) that is a real, positive time. */
export function notesReadAt(...moments: (string | number | Date | null | undefined)[]): Date {
  const ms = moments.map((m) => (m instanceof Date ? m.getTime() : Number(m))).filter((n) => Number.isFinite(n) && n > 0);
  return new Date(Math.max(0, ...ms));
}
