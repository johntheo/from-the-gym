import { sql } from "drizzle-orm";
import { connection } from "next/server";
import { db } from "@/db";

export async function GET() {
  await connection(); // sempre em tempo de request, nunca pré-renderizada no build
  try {
    await db.execute(sql`select 1`);
    return Response.json({ ok: true, db: "ok" });
  } catch (err) {
    console.error("health: banco indisponível", err);
    return Response.json({ ok: false, db: "down" }, { status: 503 });
  }
}
