import { type NextRequest, NextResponse } from "next/server";
import { isCron } from "@/lib/cron";
import { retryDeliveries } from "@/lib/deliveries";
import { runRetention } from "@/lib/retention";

export async function GET(request: NextRequest) {
  if (!isCron(request)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  // Retention first: a deleted lifter takes their failed pages with them (cascade), so none is written for nothing.
  const retention = await runRetention();
  return NextResponse.json({ ...retention, deliveries: await retryDeliveries() });
}
