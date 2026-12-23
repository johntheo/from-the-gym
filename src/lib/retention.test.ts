import { randomBytes } from "node:crypto";
import { eq, inArray, like } from "drizzle-orm";
import { NextRequest } from "next/server";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as cron } from "@/app/cron/retention/route";
import { db } from "@/db";
import { lifters, webhookDeliveries, workouts } from "@/db/schema";
import { encrypt } from "./crypto";
import { getAccessToken } from "./hevy-oauth";
import { daysLeft, runRetention } from "./retention";

// O cron também tenta de novo as entregas de TODOS os lifters; com os arquivos de teste rodando em paralelo no mesmo
// banco, isso pegava a entrega do route.test do webhook no meio do teste dele. Lá ele é testado, filtrado por lifter.
vi.mock("./deliveries", async (orig) => ({ ...(await orig<typeof import("./deliveries")>()), retryDeliveries: vi.fn(async () => ({ retried: 0, delivered: 0 })) }));

const DAY = 86_400_000;
const NOW = new Date("2027-01-10T12:00:00Z");
const ago = (days: number) => new Date(NOW.getTime() - days * DAY);

async function newLifter(cols: Partial<typeof lifters.$inferInsert> = {}) {
  const [l] = await db
    .insert(lifters)
    .values({
      hevyUserId: `rettest-${randomBytes(4).toString("hex")}`,
      username: "jane_lifts",
      accessToken: encrypt("access-ok"),
      refreshToken: encrypt("refresh-ok"),
      accessTokenExpiresAt: new Date(Date.now() + 3600_000),
      ...cols,
    })
    .returning({ id: lifters.id });
  await db.insert(workouts).values({ lifterId: l.id, id: "rettest-w1", startTime: ago(1), data: {} });
  return l.id;
}

const exists = async (id: string) => (await db.select().from(lifters).where(eq(lifters.id, id))).length === 1;
const testIds = ["rettest-old", "rettest-edge", "rettest-new"];

beforeEach(() => {
  vi.stubEnv("TOKEN_ENCRYPTION_KEY", randomBytes(32).toString("base64"));
  vi.stubEnv("HEVY_CLIENT_ID", "client-id-de-teste");
  vi.stubEnv("HEVY_CLIENT_SECRET", "client-secret-de-teste");
});

afterEach(async () => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  await db.delete(lifters).where(like(lifters.hevyUserId, "rettest-%"));
  await db.delete(webhookDeliveries).where(inArray(webhookDeliveries.workoutId, testIds));
});

afterAll(async () => {
  await db.$client.end();
});

describe("runRetention", () => {
  it("apaga IDs de webhook com mais de 30 dias", async () => {
    await db.insert(webhookDeliveries).values([
      { workoutId: "rettest-old", receivedAt: ago(31) },
      { workoutId: "rettest-edge", receivedAt: ago(29) },
      { workoutId: "rettest-new", receivedAt: ago(0) },
    ]);
    const res = await runRetention(NOW);
    const left = await db.select().from(webhookDeliveries).where(inArray(webhookDeliveries.workoutId, testIds));
    expect(left.map((r) => r.workoutId).sort()).toEqual(["rettest-edge", "rettest-new"]);
    expect(res.webhookIds).toBeGreaterThanOrEqual(1);
  });

  it("apaga lifters sem visita há mais de 90 dias, com tudo deles", async () => {
    const stale = await newLifter({ lastSeenAt: ago(91) });
    const active = await newLifter({ lastSeenAt: ago(89) });
    await runRetention(NOW);
    expect(await exists(stale)).toBe(false);
    expect(await db.select().from(workouts).where(eq(workouts.lifterId, stale))).toHaveLength(0);
    expect(await exists(active)).toBe(true);
  });

  it("apaga lifters cujo token falhou há mais de 7 dias", async () => {
    const failed = await newLifter({ lastSeenAt: NOW, tokenFailedAt: ago(8) });
    const recent = await newLifter({ lastSeenAt: NOW, tokenFailedAt: ago(6) });
    const res = await runRetention(NOW);
    expect(await exists(failed)).toBe(false);
    expect(await exists(recent)).toBe(true);
    expect(res.lifters).toBeGreaterThanOrEqual(1);
  });
});

describe("token que falha", () => {
  const expired = { accessTokenExpiresAt: new Date(Date.now() - 1000) };
  const tokenFailedAt = async (id: string) =>
    (await db.select({ t: lifters.tokenFailedAt }).from(lifters).where(eq(lifters.id, id)))[0].t;

  it("marca tokenFailedAt quando a Hevy recusa o refresh, sem sobrescrever a primeira falha", async () => {
    const id = await newLifter(expired);
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 400 })));
    await expect(getAccessToken(id)).rejects.toThrow();
    const first = await tokenFailedAt(id);
    expect(first).toBeInstanceOf(Date);
    await expect(getAccessToken(id)).rejects.toThrow();
    expect(await tokenFailedAt(id)).toEqual(first);
  });

  it("não marca em erro temporário da Hevy (5xx)", async () => {
    const id = await newLifter(expired);
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 503 })));
    await expect(getAccessToken(id)).rejects.toThrow();
    expect(await tokenFailedAt(id)).toBeNull();
  });

  it("limpa a marca quando o refresh volta a funcionar", async () => {
    const id = await newLifter({ ...expired, tokenFailedAt: ago(3) });
    const tokens = { access_token: "a2", refresh_token: "r2", expires_in: 3600 };
    vi.stubGlobal("fetch", vi.fn(async () => Response.json(tokens)));
    expect(await getAccessToken(id)).toBe("a2");
    expect(await tokenFailedAt(id)).toBeNull();
  });
});

describe("GET /cron/retention", () => {
  const call = (auth?: string) =>
    cron(new NextRequest("http://localhost/cron/retention", { headers: auth ? { authorization: auth } : {} }));

  it("recusa sem o CRON_SECRET certo", async () => {
    vi.stubEnv("CRON_SECRET", "s3cret");
    expect((await call()).status).toBe(401);
    expect((await call("Bearer wrong")).status).toBe(401);
  });

  it("recusa tudo se CRON_SECRET não estiver configurado", async () => {
    vi.stubEnv("CRON_SECRET", "");
    expect((await call("Bearer ")).status).toBe(401);
    expect((await call("Bearer undefined")).status).toBe(401);
  });

  it("roda a retenção com o secret certo", async () => {
    vi.stubEnv("CRON_SECRET", "s3cret");
    const stale = await newLifter({ lastSeenAt: new Date(Date.now() - 100 * DAY) });
    const res = await call("Bearer s3cret");
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ lifters: expect.any(Number), webhookIds: expect.any(Number) });
    expect(await exists(stale)).toBe(false);
  });
});

describe("daysLeft", () => {
  const now = new Date("2026-12-20T12:00:00Z");
  const ago = (days: number) => new Date(now.getTime() - days * 86_400_000);
  it("conta os dias até a retenção apagar, sem passar de 7 nem cair abaixo de 1", () => {
    expect(daysLeft(null, now)).toBe(7);
    expect(daysLeft(ago(0), now)).toBe(7);
    expect(daysLeft(ago(0.5), now)).toBe(7);
    expect(daysLeft(ago(5), now)).toBe(2);
    expect(daysLeft(ago(6.9), now)).toBe(1);
    expect(daysLeft(ago(9), now)).toBe(1);
  });

  it("relógio adiantado (token_failed_at no futuro) não passa de 7", () => {
    expect(daysLeft(ago(-2), now)).toBe(7);
  });
});
