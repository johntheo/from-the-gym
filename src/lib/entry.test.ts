import { randomBytes } from "node:crypto";
import { eq, like } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/db";
import { entries, lifters, pushSubscriptions } from "@/db/schema";
import { lifterEntry, lifterZone } from "./entry";
import { signSession } from "./session";

const newLifter = async () =>
  (
    await db
      .insert(lifters)
      .values({ hevyUserId: `entrytest-${randomBytes(4).toString("hex")}`, username: "x", accessToken: "unused", refreshToken: "unused", accessTokenExpiresAt: new Date(Date.now() + 3600_000) })
      .returning()
  )[0].id;
const row = { fact: "longestGap", type: "longestGap", character: "the-locker", role: "noir", text: "66 days.", source: "fallback" } as const;

let zoned = "";
let plain = "";
beforeAll(() => vi.stubEnv("SESSION_SECRET", "session-secret-de-teste"));
afterAll(async () => {
  await db.delete(lifters).where(like(lifters.hevyUserId, "entrytest-%"));
  await db.$client.end();
});

describe("lifterEntry", () => {
  beforeAll(async () => {
    [zoned, plain] = [await newLifter(), await newLifter()];
    await db.insert(pushSubscriptions).values({ endpoint: `https://push.test/${randomBytes(4).toString("hex")}`, lifterId: zoned, p256dh: "k", auth: "a", timeZone: "America/Sao_Paulo" });
  });

  it("time zone: the push one, else the browser's tz cookie, else UTC; a bad zone is skipped", async () => {
    const [a] = await db.insert(entries).values({ ...row, lifterId: zoned, kind: "entry" }).returning();
    const [b] = await db.insert(entries).values({ ...row, lifterId: plain, kind: "entry" }).returning();
    expect((await lifterEntry(signSession(zoned), a.id, "Asia/Tokyo"))?.timeZone).toBe("America/Sao_Paulo");
    expect((await lifterEntry(signSession(plain), b.id, "America/Los_Angeles"))?.timeZone).toBe("America/Los_Angeles");
    expect((await lifterEntry(signSession(plain), b.id, "Mars/Olympus"))?.timeZone).toBe("UTC");
    expect((await lifterEntry(signSession(plain), b.id))?.timeZone).toBe("UTC");
    expect(await lifterZone(zoned, "Asia/Tokyo")).toBe("America/Sao_Paulo");
    expect(await lifterZone(plain, "Asia/Tokyo")).toBe("Asia/Tokyo");
    expect(await lifterZone(plain)).toBe("UTC");
    // No request (webhook): the zone the last home visit saved.
    await db.update(lifters).set({ timeZone: "Asia/Tokyo" }).where(eq(lifters.id, plain));
    expect(await lifterZone(plain)).toBe("Asia/Tokyo");
    expect(await lifterZone(plain, "America/Los_Angeles")).toBe("America/Los_Angeles");
    await db.update(lifters).set({ timeZone: null }).where(eq(lifters.id, plain));
  });

  it("a recado (kind note) has a card too: found, with its kind", async () => {
    const [note] = await db.insert(entries).values({ ...row, lifterId: plain, kind: "note" }).returning();
    expect(await lifterEntry(signSession(plain), note.id)).toMatchObject({ id: note.id, kind: "note" });
  });
});
