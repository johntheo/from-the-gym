import { createHmac, timingSafeEqual } from "node:crypto";
import { eq } from "drizzle-orm";
import { after, NextResponse } from "next/server";
import { db } from "@/db";
import { lifters, webhookDeliveries } from "@/db/schema";
import { writeDiaryPage } from "@/lib/diary";

// Webhook do app na Hevy (developers.hevy.com/docs): POST { type, workoutId, userId } com
// Hevy-Signature = "sha256=" + HMAC-SHA256 do corpo cru com o client secret. Qualquer coisa além de
// 200 em 5 s é reenviada (1, 5 e 15 min), então respondemos logo e escrevemos a página no after().

function signed(body: string, header: string | null) {
  const expected = Buffer.from(`sha256=${createHmac("sha256", process.env.HEVY_CLIENT_SECRET ?? "").update(body).digest("hex")}`);
  const received = Buffer.from(header ?? "");
  return !!process.env.HEVY_CLIENT_SECRET && received.length === expected.length && timingSafeEqual(received, expected);
}

export async function POST(request: Request) {
  const body = await request.text();
  if (!signed(body, request.headers.get("hevy-signature"))) return new NextResponse(null, { status: 401 });

  let event: { type?: unknown; workoutId?: unknown; userId?: unknown };
  try {
    event = JSON.parse(body);
  } catch {
    return new NextResponse(null, { status: 400 });
  }
  const { type, workoutId, userId } = event;
  if (type !== "workout.created" || typeof workoutId !== "string" || typeof userId !== "string") return new NextResponse(null, { status: 200 });

  // Lifter que desconectou (ou nunca conectou): nada a fazer, e não guardamos o ID.
  const [lifter] = await db.select({ id: lifters.id }).from(lifters).where(eq(lifters.hevyUserId, userId));
  if (!lifter) return new NextResponse(null, { status: 200 });

  // Dedupe antes de responder: reenvios e entregas simultâneas do mesmo treino batem na PK e param aqui.
  // shortcut: se o after() falhar, o treino fica sem página (a Hevy não reenvia um 200); trocar por fila se acontecer.
  const [fresh] = await db.insert(webhookDeliveries).values({ workoutId }).onConflictDoNothing().returning();
  if (fresh) after(() => writeDiaryPage(lifter.id).catch((err) => console.error("webhook: página falhou", err)));
  return new NextResponse(null, { status: 200 });
}
