import { createHmac, randomBytes } from "node:crypto";
import { eq, inArray, like } from "drizzle-orm";
import { NextRequest } from "next/server";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db";
import { entries, lifters, webhookDeliveries } from "@/db/schema";
import { benchBro } from "@/facts/personas/bench-bro";
import { encrypt } from "@/lib/crypto";
import { HEVY_API_URL } from "@/lib/hevy-sync";

// after() só existe dentro de um request do Next; aqui guardamos os callbacks e rodamos na mão.
const pending = vi.hoisted(() => [] as (() => unknown)[]);
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: (cb: () => unknown) => pending.push(cb) }));
const { POST } = await import("./route");

const SECRET = "client-secret-de-teste";
const sign = (body: string, secret = SECRET) => `sha256=${createHmac("sha256", secret).update(body).digest("hex")}`;
const workoutIds: string[] = [];

function webhook(payload: object, signature?: string) {
  const body = JSON.stringify(payload);
  return new NextRequest("http://localhost/webhooks/hevy", {
    method: "POST",
    headers: { "content-type": "application/json", "hevy-signature": signature ?? sign(body) },
    body,
  });
}

const created = (userId: string) => {
  const workoutId = `whtest-${randomBytes(4).toString("hex")}`;
  workoutIds.push(workoutId);
  return { type: "workout.created", workoutId, userId };
};

async function runAfter() {
  while (pending.length) await pending.shift()!();
}

const pages = async () => db.select().from(entries).where(eq(entries.lifterId, lifterId)).orderBy(entries.createdAt);

/** API da Hevy de mentira com o histórico do Bench Bro (cabe numa página de cada). */
const fetchMock = vi.fn(async (input: URL) => {
  const url = new URL(input);
  expect(url.origin).toBe(HEVY_API_URL);
  if (url.pathname === "/v1/workouts") return Response.json({ page: 1, page_count: 1, workouts: benchBro.workouts });
  if (url.pathname === "/v1/exercise_templates") return Response.json({ page: 1, page_count: 1, exercise_templates: benchBro.templates });
  if (url.pathname === "/v1/workouts/events") return Response.json({ page: 1, page_count: 0, events: [] });
  return new Response("{}", { status: 404 });
});

let lifterId: string;
let hevyUserId: string;

beforeEach(async () => {
  vi.stubEnv("HEVY_CLIENT_SECRET", SECRET);
  vi.stubEnv("TOKEN_ENCRYPTION_KEY", randomBytes(32).toString("base64"));
  vi.stubEnv("OPENROUTER_API_KEY", ""); // sem LLM: texto pronto do personagem
  vi.stubGlobal("fetch", fetchMock);
  hevyUserId = `whtest-${randomBytes(4).toString("hex")}`;
  const [l] = await db
    .insert(lifters)
    .values({
      hevyUserId,
      username: "jane_lifts",
      accessToken: encrypt("access-ok"),
      refreshToken: encrypt("refresh-ok"),
      accessTokenExpiresAt: new Date(Date.now() + 3600_000),
    })
    .returning({ id: lifters.id });
  lifterId = l.id;
});

afterEach(async () => {
  pending.length = 0;
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  await db.delete(lifters).where(like(lifters.hevyUserId, "whtest-%"));
  if (workoutIds.length) await db.delete(webhookDeliveries).where(inArray(webhookDeliveries.workoutId, workoutIds));
});

afterAll(async () => {
  await db.$client.end();
});

describe("POST /webhooks/hevy", () => {
  it("treino novo: responde 200 e depois grava uma página do diário", async () => {
    const res = await POST(webhook(created(hevyUserId)));
    expect(res.status).toBe(200);
    expect(await pages()).toHaveLength(0); // o trabalho pesado fica para o after()

    await runAfter();
    const [page, ...rest] = await pages();
    expect(rest).toHaveLength(0);
    expect(page).toMatchObject({ kind: "entry", source: "fallback" });
    expect(page.text).toMatch(/\d/);
  });

  it("reenvio do mesmo workoutId não duplica a página", async () => {
    const payload = created(hevyUserId);
    expect((await POST(webhook(payload))).status).toBe(200);
    await runAfter();
    expect((await POST(webhook(payload))).status).toBe(200);
    await runAfter();
    expect(await pages()).toHaveLength(1);
  });

  it("treinos seguintes trazem outro fato, não a mesma página de novo", async () => {
    for (let i = 0; i < 3; i++) {
      await POST(webhook(created(hevyUserId)));
      await runAfter();
    }
    const types = (await pages()).map((p) => p.type);
    expect(new Set(types).size).toBe(3);
  });

  it("assinatura errada ou ausente: 401 e nada é gravado", async () => {
    const payload = created(hevyUserId);
    const body = JSON.stringify(payload);
    expect((await POST(webhook(payload, sign(body, "outro-secret")))).status).toBe(401);
    expect((await POST(webhook(payload, ""))).status).toBe(401);
    // corpo alterado depois de assinado
    const tampered = new NextRequest("http://localhost/webhooks/hevy", {
      method: "POST",
      headers: { "hevy-signature": sign(body) },
      body: body.replace("workout.created", "workout.created "),
    });
    expect((await POST(tampered)).status).toBe(401);

    expect(pending).toHaveLength(0);
    expect(await db.select().from(webhookDeliveries).where(eq(webhookDeliveries.workoutId, payload.workoutId))).toHaveLength(0);
  });

  it("lifter desconhecido ou outro tipo de evento: 200 e ignora", async () => {
    expect((await POST(webhook(created("whtest-ninguem")))).status).toBe(200);
    expect((await POST(webhook({ ...created(hevyUserId), type: "workout.deleted" }))).status).toBe(200);
    expect(pending).toHaveLength(0);
  });

  it("JSON inválido mas assinado: 400", async () => {
    const body = "{nope";
    const req = new NextRequest("http://localhost/webhooks/hevy", { method: "POST", headers: { "hevy-signature": sign(body) }, body });
    expect((await POST(req)).status).toBe(400);
  });
});
