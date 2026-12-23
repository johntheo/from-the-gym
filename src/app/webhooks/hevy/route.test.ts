import { createHmac, randomBytes } from "node:crypto";
import { eq, inArray, like } from "drizzle-orm";
import { NextRequest } from "next/server";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db";
import { entries, lifters, webhookDeliveries } from "@/db/schema";
import { benchBro } from "@/facts/personas/bench-bro";
import { encrypt } from "@/lib/crypto";
import { MAX_ATTEMPTS, retryDeliveries } from "@/lib/deliveries";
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
  it("treino novo: responde 200 e grava uma página do diário", async () => {
    const payload = created(hevyUserId);
    const res = await POST(webhook(payload));
    expect(res.status).toBe(200);

    await runAfter();
    const [page, ...rest] = await pages();
    expect(rest).toHaveLength(0);
    expect(page).toMatchObject({ kind: "entry", source: "fallback", workoutId: payload.workoutId, attachedAt: null });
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

  it("JSON inválido ou que não é objeto, mas assinado: 400", async () => {
    for (const body of ["{nope", "null", "3", '"x"']) {
      const req = new NextRequest("http://localhost/webhooks/hevy", { method: "POST", headers: { "hevy-signature": sign(body) }, body });
      expect((await POST(req)).status, body).toBe(400);
    }
  });

  const delivery = async (workoutId: string) => (await db.select().from(webhookDeliveries).where(eq(webhookDeliveries.workoutId, workoutId)))[0];
  const hevyDown = () => vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 503 })));

  it("geração falha: não queima o workoutId, a Hevy reenvia e a página sai", async () => {
    const payload = created(hevyUserId);
    vi.spyOn(console, "error").mockImplementation(() => {});
    hevyDown();
    const res = await POST(webhook(payload));
    await runAfter();
    expect(res.status).toBe(500); // a Hevy só reenvia o que não recebeu 200
    expect(await delivery(payload.workoutId)).toMatchObject({ lifterId, attempts: 1, failedAt: expect.any(Date) });

    vi.stubGlobal("fetch", fetchMock);
    expect((await POST(webhook(payload))).status).toBe(200);
    await runAfter();
    expect(await pages()).toHaveLength(1);
    // Saiu: a linha esquece o lifter e um reenvio atrasado não escreve outra.
    expect(await delivery(payload.workoutId)).toMatchObject({ lifterId: null, failedAt: null });
    expect((await POST(webhook(payload))).status).toBe(200);
    await runAfter();
    expect(await pages()).toHaveLength(1);
    vi.restoreAllMocks();
  });

  it("falha sem reenvio da Hevy: o cron diário escreve a página; para depois de MAX_ATTEMPTS tentativas", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const ok = created(hevyUserId);
    const stuck = created(hevyUserId);
    hevyDown();
    await POST(webhook(ok));
    await POST(webhook(stuck));
    await runAfter();

    // Hevy voltou: o cron pega as duas falhas.
    vi.stubGlobal("fetch", fetchMock);
    await db.update(webhookDeliveries).set({ attempts: MAX_ATTEMPTS - 1 }).where(eq(webhookDeliveries.workoutId, stuck.workoutId));
    hevyDown();
    expect(await retryDeliveries({ lifterIds: [lifterId] })).toEqual({ retried: 2, delivered: 0 });
    expect(await delivery(stuck.workoutId)).toMatchObject({ attempts: MAX_ATTEMPTS });
    const gaveUp = vi.mocked(console.error).mock.calls.filter(([msg]) => String(msg).includes("esgotou"));
    expect(gaveUp).toEqual([[`webhook: entrega ${stuck.workoutId} esgotou as ${MAX_ATTEMPTS} tentativas; a página não sai`]]);

    vi.stubGlobal("fetch", fetchMock);
    expect(await retryDeliveries({ lifterIds: [lifterId] })).toEqual({ retried: 1, delivered: 1 });
    expect((await pages()).map((p) => p.workoutId)).toEqual([ok.workoutId]);
    // Sem tentativas: nem o cron nem um reenvio da Hevy tentam de novo.
    expect((await POST(webhook(stuck))).status).toBe(200);
    expect(pending).toHaveLength(0);
    expect(await retryDeliveries({ lifterIds: [lifterId] })).toEqual({ retried: 0, delivered: 0 });
    vi.restoreAllMocks();
  });

  it("tentativa que nunca terminou (a função morreu): o cron pega depois de um tempo, não enquanto pode estar rodando", async () => {
    const payload = created(hevyUserId);
    await db.insert(webhookDeliveries).values({ workoutId: payload.workoutId, lifterId });
    expect(await retryDeliveries({ lifterIds: [lifterId] })).toEqual({ retried: 0, delivered: 0 });
    await db.update(webhookDeliveries).set({ claimedAt: new Date(Date.now() - 3600_000) }).where(eq(webhookDeliveries.workoutId, payload.workoutId));
    expect(await retryDeliveries({ lifterIds: [lifterId] })).toEqual({ retried: 1, delivered: 1 });
    expect((await pages()).map((p) => p.workoutId)).toEqual([payload.workoutId]);
  });

  it("entregas simultâneas do mesmo treino geram uma página só", async () => {
    const payload = created(hevyUserId);
    const res = await Promise.all(Array.from({ length: 5 }, () => POST(webhook(payload))));
    await runAfter();
    expect(res.map((r) => r.status)).toEqual([200, 200, 200, 200, 200]);
    expect(await pages()).toHaveLength(1);
  });
});
