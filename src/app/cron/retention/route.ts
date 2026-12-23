import { createHash, timingSafeEqual } from "node:crypto";
import { type NextRequest, NextResponse } from "next/server";
import { runRetention } from "@/lib/retention";

const digest = (s: string) => createHash("sha256").update(s).digest();

// A Vercel chama o cron com "Authorization: Bearer $CRON_SECRET". Sem secret configurado, ninguém entra.
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const auth = request.headers.get("authorization") ?? "";
  if (!secret || !timingSafeEqual(digest(auth), digest(`Bearer ${secret}`))) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  return NextResponse.json(await runRetention());
}
