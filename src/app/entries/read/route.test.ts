import { eq, like } from "drizzle-orm";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/db";
import { entries, lifters } from "@/db/schema";
import { SESSION_COOKIE, signSession } from "@/lib/session";
import { POST as readAll } from "../read-all/route";
import { POST as read } from "./route";

const req = (path: string, body: unknown, lifterId?: string) =>
  new NextRequest(`http://localhost:3000${path}`, {
    method: "POST",
    headers: { "content-type": "text/plain", ...(lifterId && { cookie: `${SESSION_COOKIE}=${signSession(lifterId)}` }) },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
const row = { fact: "f", type: "t", character: "the-locker", role: "noir", text: "x", source: "fallback", kind: "note" } as const;
const unread = async (lifterId: string) => (await db.select().from(entries).where(eq(entries.lifterId, lifterId))).filter((e) => !e.readAt).map((e) => e.id).sort();

let me = "";
let other = "";
beforeAll(async () => {
  vi.stubEnv("SESSION_SECRET", "session-secret-de-teste");
  [me, other] = (
    await db
      .insert(lifters)
      .values(["a", "b"].map((x) => ({ hevyUserId: `readtest-${Date.now()}-${x}`, username: x, accessToken: "x", refreshToken: "x", accessTokenExpiresAt: new Date() })))
      .returning({ id: lifters.id })
  ).map((r) => r.id);
});
afterAll(async () => {
  await db.delete(lifters).where(like(lifters.hevyUserId, "readtest-%"));
  vi.unstubAllEnvs();
  await db.$client.end();
});

describe("lido / não lido", () => {
  it("marca só as notas do lifter da sessão; a de outro não muda; Mark all as read zera", async () => {
    const [a, b, c] = await db.insert(entries).values([{ ...row, lifterId: me }, { ...row, lifterId: me }, { ...row, lifterId: me }]).returning({ id: entries.id });
    const [theirs] = await db.insert(entries).values({ ...row, lifterId: other }).returning({ id: entries.id });

    expect((await read(req("/entries/read", { ids: [a.id, theirs.id, "nope", 42] }, me))).status).toBe(204);
    expect(await unread(me)).toEqual([b.id, c.id].sort());
    expect(await unread(other)).toEqual([theirs.id]);

    expect((await readAll(req("/entries/read-all", {}, me))).status).toBe(204);
    expect(await unread(me)).toEqual([]);
    expect(await unread(other)).toEqual([theirs.id]);
  });

  it("sem sessão 401; corpo sem ids 400", async () => {
    expect((await read(req("/entries/read", { ids: [] }))).status).toBe(401);
    expect((await readAll(req("/entries/read-all", {}))).status).toBe(401);
    expect((await read(req("/entries/read", "not json", me))).status).toBe(400);
    expect((await read(req("/entries/read", { ids: "x" }, me))).status).toBe(400);
  });
});
