import { createHmac, timingSafeEqual } from "node:crypto";
import { eq } from "drizzle-orm";
import { after, NextResponse } from "next/server";
import { db } from "@/db";
import { lifters, webhookDeliveries } from "@/db/schema";
import { writeDiaryPage } from "@/lib/diary";

// Webhook do app na Hevy (developers.hevy.com/docs): POST { type, workoutId, userId } com
// Hevy-Signature = "sha256=" + HMAC-SHA256 do corpo cru com o client secret. Qualquer coisa além de
// 200 em 5 s é reenviada (1, 5 e 15 min). Esperamos a página até WAIT_MS: falha rápida vira 500 e a Hevy
// reenvia; geração mais lenta (LLM) termina no after().
const WAIT_MS = 4000;

function signed(body: string, header: string | null) {
  const expected = Buffer.from(`sha256=${createHmac("sha256", process.env.HEVY_CLIENT_SECRET ?? "").update(body).digest("hex")}`);
  const received = Buffer.from(header ?? "");
  return !!process.env.HEVY_CLIENT_SECRET && received.length === expected.length && timingSafeEqual(received, expected);
}

export async function POST(request: Request) {
  const body = await request.text();
  if (!signed(body, request.headers.get("hevy-signature"))) return new NextResponse(null, { status: 401 });

  let event: { type?: unknown; workoutId?: unknown; userId?: unknown } | null;
  try {
    event = JSON.parse(body);
  } catch {
    return new NextResponse(null, { status: 400 });
  }
  if (typeof event !== "object" || event === null) return new NextResponse(null, { status: 400 });
  const { type, workoutId, userId } = event;
  if (type !== "workout.created" || typeof workoutId !== "string" || typeof userId !== "string") return new NextResponse(null, { status: 200 });

  // Lifter que desconectou (ou nunca conectou): nada a fazer, e não guardamos o ID.
  const [lifter] = await db.select({ id: lifters.id }).from(lifters).where(eq(lifters.hevyUserId, userId));
  if (!lifter) return new NextResponse(null, { status: 200 });

  // Dedupe: reenvios e entregas simultâneas do mesmo treino batem na PK e param aqui.
  const [fresh] = await db.insert(webhookDeliveries).values({ workoutId }).onConflictDoNothing().returning();
  if (!fresh) return new NextResponse(null, { status: 200 });

  // Na falha, solta o workoutId para o reenvio da Hevy não ser descartado como repetido.
  const page = writeDiaryPage(lifter.id, workoutId).then(
    () => true,
    async (err) => {
      console.error("webhook: página falhou", err);
      await db.delete(webhookDeliveries).where(eq(webhookDeliveries.workoutId, workoutId));
      return false;
    },
  );
  // shortcut: falha depois de WAIT_MS já respondeu 200, então a Hevy não reenvia; trocar por fila se acontecer.
  const ok = await Promise.race([page, new Promise<true>((r) => setTimeout(r, WAIT_MS, true))]);
  if (!ok) return new NextResponse(null, { status: 500 });
  after(() => page);
  return new NextResponse(null, { status: 200 });
}
