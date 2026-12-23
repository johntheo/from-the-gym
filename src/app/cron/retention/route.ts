import { type NextRequest, NextResponse } from "next/server";
import { isCron } from "@/lib/cron";
import { runRetention } from "@/lib/retention";

export async function GET(request: NextRequest) {
  if (!isCron(request)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  return NextResponse.json(await runRetention());
}
