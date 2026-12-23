// The lifter's time zone, for dates on pages, cards and bilhetes. Pure: the client error page renders logbook-view.

/** Cookie the browser writes with its IANA zone (layout.tsx), for lifters without push (whose zone is saved with it). */
export const TZ_COOKIE = "tz";

/** The first zone the runtime knows, else UTC: a bad zone must never break a page. */
export function validZone(...zones: (string | null | undefined)[]): string {
  for (const zone of zones) {
    if (!zone) continue;
    try {
      new Intl.DateTimeFormat("en-US", { timeZone: zone });
      return zone;
    } catch {}
  }
  return "UTC";
}

/** "December 22", in the lifter's zone. */
export const dayOf = (d: Date, timeZone?: string) => d.toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: validZone(timeZone) });

/** "Mon, Dec 22", in the lifter's zone: the bilhete's date line. */
export const dayLabel = (d: Date, timeZone?: string) =>
  d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: validZone(timeZone) });

/** What a note is about: a workout page carries its workout's title and start, a recado (kind "note") only when it was left. */
export type Timed = { kind?: "entry" | "note"; title?: string | null; startTime?: Date | null; createdAt: Date };

/** When the note's event happened: the workout's start for its page, else when the note was left. Never "now". */
export const noteAt = (n: Timed) => (n.kind === "note" ? n.createdAt : (n.startTime ?? n.createdAt));

// "7:40 PM" never splits from its dot or its PM, on any width.
const time = (d: Date, timeZone: string) =>
  d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: validZone(timeZone) }).replace(/\s/g, "\u00a0");

/** "Chest Day · 7:40 PM" (the dot goes with the time when it wraps) for a workout's page, "Left in your locker · 9:12 PM" for a recado. The feed's and the card's. */
export function noteMeta(n: Timed, timeZone: string) {
  if (n.kind === "note") return `Left in your locker ·\u00a0${time(n.createdAt, timeZone)}`;
  return `${n.title || "Your logbook"} ·\u00a0${time(noteAt(n), timeZone)}`;
}

/** Writes the browser's zone into TZ_COOKIE; inlined in layout.tsx so it runs before any page reads it. */
export const TZ_SCRIPT = `try{document.cookie="${TZ_COOKIE}="+encodeURIComponent(Intl.DateTimeFormat().resolvedOptions().timeZone)+";path=/;max-age=31536000;samesite=lax"}catch(e){}`;

/**
 * For a page rendered in `zone` from the tz cookie (or UTC without it): if the browser's zone differs (the first visit,
 * before TZ_SCRIPT wrote the cookie, or a trip), reload once, hidden, so the wrong day never shows. Once per tab, so
 * cookies turned off can't loop. `zone` passed validZone, so it's a plain IANA name, safe inside the script.
 */
export const zoneCheckScript = (zone: string) =>
  `try{if(Intl.DateTimeFormat().resolvedOptions().timeZone!==${JSON.stringify(zone)}&&!sessionStorage.getItem("tz-reload")){sessionStorage.setItem("tz-reload","1");document.documentElement.style.visibility="hidden";location.reload()}}catch(e){}`;
