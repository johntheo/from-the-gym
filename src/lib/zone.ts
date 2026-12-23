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

/** Writes the browser's zone into TZ_COOKIE; inlined in layout.tsx so it runs before any page reads it. */
export const TZ_SCRIPT = `try{document.cookie="${TZ_COOKIE}="+encodeURIComponent(Intl.DateTimeFormat().resolvedOptions().timeZone)+";path=/;max-age=31536000;samesite=lax"}catch(e){}`;
