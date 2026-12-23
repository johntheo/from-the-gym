import { eq, like } from "drizzle-orm";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/db";
import { lifters, pushSubscriptions } from "@/db/schema";
import { SESSION_COOKIE, signSession } from "@/lib/session";
import { DELETE, GET, POST } from "./route";

const BASE = "http://localhost:3000";
const sub = (id: string) => ({ endpoint: `https://fcm.googleapis.com/fcm/send/${id}`, keys: { p256dh: "p", auth: "a" } });
const req = (method: string, body: unknown, lifterId?: string) =>
  new NextRequest(`${BASE}/push/subscribe`, {
    method,
    headers: { "content-type": "application/json", ...(lifterId && { cookie: `${SESSION_COOKIE}=${signSession(lifterId)}` }) },
    body: JSON.stringify(body),
  });
const subsOf = (lifterId: string) => db.select().from(pushSubscriptions).where(eq(pushSubscriptions.lifterId, lifterId));

let me = "";
let other = "";
beforeAll(async () => {
  vi.stubEnv("SESSION_SECRET", "session-secret-de-teste");
  const rows = await db
    .insert(lifters)
    .values(["a", "b"].map((x) => ({ hevyUserId: `subtest-${Date.now()}-${x}`, username: x, accessToken: "x", refreshToken: "x", accessTokenExpiresAt: new Date() })))
    .returning({ id: lifters.id });
  [me, other] = rows.map((r) => r.id);
});
afterAll(async () => {
  await db.delete(lifters).where(like(lifters.hevyUserId, "subtest-%"));
  vi.unstubAllEnvs();
});

describe("/push/subscribe", () => {
  it("liga e desliga os textos deste navegador", async () => {
    expect((await POST(req("POST", { subscription: sub(me), timeZone: "America/Sao_Paulo" }, me))).status).toBe(200);
    expect(await subsOf(me)).toMatchObject([{ endpoint: sub(me).endpoint, timeZone: "America/Sao_Paulo" }]);

    expect((await DELETE(req("DELETE", { endpoint: sub(me).endpoint }, me))).status).toBe(200);
    expect(await subsOf(me)).toHaveLength(0);
  });

  it("não apaga a assinatura de outro lifter nem aceita sem sessão", async () => {
    await POST(req("POST", { subscription: sub(other), timeZone: "UTC" }, other));
    expect((await DELETE(req("DELETE", { endpoint: sub(other).endpoint }, me))).status).toBe(200);
    expect(await subsOf(other)).toHaveLength(1);
    expect((await DELETE(req("DELETE", { endpoint: sub(other).endpoint }))).status).toBe(401);
    expect((await DELETE(req("DELETE", {}, me))).status).toBe(400);
  });

  it("recusa o endpoint que já é de outro lifter e não troca o dono", async () => {
    await POST(req("POST", { subscription: sub(other), timeZone: "UTC" }, other));
    const res = await POST(req("POST", { subscription: { ...sub(other), keys: { p256dh: "x", auth: "y" } }, timeZone: "Asia/Tokyo" }, me));
    expect(res.status).toBe(409);
    expect(await subsOf(other)).toMatchObject([{ endpoint: sub(other).endpoint, p256dh: "p", timeZone: "UTC" }]);
    // O próprio dono ainda atualiza o fuso.
    expect((await POST(req("POST", { subscription: sub(other), timeZone: "Asia/Tokyo" }, other))).status).toBe(200);
    expect(await subsOf(other)).toMatchObject([{ timeZone: "Asia/Tokyo" }]);
  });

  it("GET diz se o servidor ainda manda para este navegador (depois de um 404/410 ou do Erase, não)", async () => {
    const check = (endpoint: string, lifterId?: string) =>
      GET(new NextRequest(`${BASE}/push/subscribe?endpoint=${encodeURIComponent(endpoint)}`, { headers: lifterId ? { cookie: `${SESSION_COOKIE}=${signSession(lifterId)}` } : {} }));
    const mine = sub(`${me}-check`);
    await POST(req("POST", { subscription: mine, timeZone: "UTC" }, me));
    expect(await (await check(mine.endpoint, me)).json()).toEqual({ state: "on" });
    // The push service gave up and sendRecado deleted the row.
    await db.delete(pushSubscriptions).where(eq(pushSubscriptions.endpoint, mine.endpoint));
    expect(await (await check(mine.endpoint, me)).json()).toEqual({ state: "off" });
    // Another lifter's endpoint on this browser: off for me, but not mine to unsubscribe.
    await POST(req("POST", { subscription: sub(`${other}-check`), timeZone: "UTC" }, other));
    expect(await (await check(sub(`${other}-check`).endpoint, me)).json()).toEqual({ state: "other" });
    expect((await check(mine.endpoint)).status).toBe(401);
  });
});
