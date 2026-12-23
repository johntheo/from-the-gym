import { createHash, timingSafeEqual } from "node:crypto";
import type { NextRequest } from "next/server";

const digest = (s: string) => createHash("sha256").update(s).digest();

// A Vercel chama o cron com "Authorization: Bearer $CRON_SECRET". Sem secret configurado, ninguém entra.
export function isCron(request: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  const auth = request.headers.get("authorization") ?? "";
  return !!secret && timingSafeEqual(digest(auth), digest(`Bearer ${secret}`));
}
