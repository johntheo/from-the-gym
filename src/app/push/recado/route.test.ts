import { like } from "drizzle-orm";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { db } from "@/db";
import { lifters } from "@/db/schema";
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
