import { like } from "drizzle-orm";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { db } from "@/db";
import { entries, lifters } from "@/db/schema";
import { SESSION_COOKIE, signSession } from "@/lib/session";
import { POST } from "./route";

let refused = "";
beforeAll(async () => {
  vi.stubEnv("SESSION_SECRET", "session-secret-de-teste");
  [{ id: refused }] = await db
    .insert(lifters)
    .values({ hevyUserId: `recadoroute-${Date.now()}`, username: "r", accessToken: "x", refreshToken: "x", accessTokenExpiresAt: new Date(), tokenFailedAt: new Date() })
    .returning({ id: lifters.id });
});
afterAll(async () => {
  await db.delete(lifters).where(like(lifters.hevyUserId, "recadoroute-%"));
  vi.unstubAllEnvs();
});

it("token recusado pela Hevy: nem o recado de demonstração sai", async () => {
  const req = new NextRequest("http://localhost:3000/push/recado", {
    method: "POST",
    headers: { "content-type": "application/json", cookie: `${SESSION_COOKIE}=${signSession(refused)}` },
    body: "{}",
  });
  expect((await POST(req)).status).toBe(409);
});

it("dia cheio (3 notas hoje): o 4º não é escrito, 409 day full", async () => {
  const [{ id }] = await db
    .insert(lifters)
    .values({ hevyUserId: `recadoroute-full-${Date.now()}`, username: "r", accessToken: "x", refreshToken: "x", accessTokenExpiresAt: new Date() })
    .returning({ id: lifters.id });
  const today = new Date().toISOString().slice(0, 10);
  const row = { lifterId: id, kind: "note", fact: "f", type: "t", character: "the-locker", role: "noir", text: "x", source: "fallback", day: today } as const;
  // Old enough that the 30 s cooldown doesn't answer first.
  const createdAt = new Date(Date.now() - 3600_000);
  await db.insert(entries).values([{ ...row, createdAt }, { ...row, createdAt }, { ...row, createdAt }]);
  const req = new NextRequest("http://localhost:3000/push/recado", {
    method: "POST",
    headers: { "content-type": "application/json", cookie: `${SESSION_COOKIE}=${signSession(id)}; tz=UTC` },
    body: "{}",
  });
  const res = await POST(req);
  expect(res.status).toBe(409);
  expect(await res.json()).toEqual({ error: "day full" });
});
