import { validZone, zoneCheckScript } from "@/lib/zone";

/**
 * Put before a page's dates: reloads once if they came out in a zone other than the browser's (zoneCheckScript).
 * Only when the zone came from the tz `cookie` (or UTC without it): a push zone wins over the browser's.
 */
export function ZoneCheck({ zone, cookie }: { zone: string; cookie?: string }) {
  if (validZone(cookie) !== zone) return null;
  return <script dangerouslySetInnerHTML={{ __html: zoneCheckScript(zone) }} />;
}
