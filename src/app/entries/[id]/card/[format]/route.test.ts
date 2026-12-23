import { randomBytes } from "node:crypto";
import { like } from "drizzle-orm";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/db";
import { entries, lifters } from "@/db/schema";
import { SESSION_COOKIE, signSession } from "@/lib/session";
import { GET } from "./route";

let owner = "";
let other = "";
let entryId = "";

const newLifter = async () =>
  (
    await db
      .insert(lifters)
      .values({
        hevyUserId: `cardtest-${randomBytes(4).toString("hex")}`,
        username: "jane_lifts",
        accessToken: "unused",
        refreshToken: "unused",
        accessTokenExpiresAt: new Date(Date.now() + 3600_000),
      })
      .returning()
  )[0].id;

beforeAll(async () => {
  vi.stubEnv("SESSION_SECRET", "session-secret-de-teste");
  owner = await newLifter();
  other = await newLifter();
  [{ id: entryId }] = await db
    .insert(entries)
    .values({ lifterId: owner, kind: "entry", fact: "longestGap", type: "longestGap", character: "the-locker", role: "noir", text: "66 days. You walked out. They never do.", source: "fallback" })
    .returning();
});

afterAll(async () => {
  await db.delete(lifters).where(like(lifters.hevyUserId, "cardtest-%"));
  await db.$client.end();
});

const get = (id: string, format: string, lifterId?: string) => {
  const req = new NextRequest(`http://localhost:3000/entries/${id}/card/${format}`);
  if (lifterId) req.cookies.set(SESSION_COOKIE, signSession(lifterId));
  return GET(req, { params: Promise.resolve({ id, format }) });
};

describe("GET /entries/:id/card/:format", () => {
  it("gives the owner a PNG in both formats", async () => {
    for (const format of ["1x1", "9x16"]) {
      const res = await get(entryId, format, owner);
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type")).toBe("image/png");
      // Not kept in the browser cache: after Erase the same URL must be a 404, not yesterday's card.
      expect(res.headers.get("cache-control")).toBe("private, no-store");
      // One name per entry, so a second page's download doesn't overwrite (or become "(1)") the first one.
      expect(res.headers.get("content-disposition")).toMatch(new RegExp(`filename="from-the-gym-\\d{4}-\\d{2}-\\d{2}-${entryId.slice(0, 8)}-${format}\\.png"`));
      // ImageResponse renders as the body is read. Read it here: left unread, the render (CPU-bound, first one loads fonts and wasm)
      // ran on into the next tests and pushed their DB reads past 5 s on CI.
      expect((await res.arrayBuffer()).byteLength).toBeGreaterThan(0);
    }
  }, 30_000);

  it("a recado has its own card too (NOTE stamp), only for its lifter", async () => {
    const [note] = await db
      .insert(entries)
      .values({ lifterId: owner, kind: "note", fact: "longestGap", type: "longestGap", character: "the-locker", role: "noir", text: "66 days. Still here.", source: "fallback" })
      .returning();
    const res = await get(note.id, "9x16", owner);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/png");
    expect((await res.arrayBuffer()).byteLength).toBeGreaterThan(0);
    expect((await get(note.id, "9x16", other)).status).toBe(404);
  }, 30_000);

  it("is a 404 without a session, for another lifter, a bad id or a bad format", async () => {
    expect((await get(entryId, "1x1")).status).toBe(404);
    expect((await get(entryId, "1x1", other)).status).toBe(404);
    expect((await get("not-a-uuid", "1x1", owner)).status).toBe(404);
    expect((await get(entryId, "4x5", owner)).status).toBe(404);
  });
});
