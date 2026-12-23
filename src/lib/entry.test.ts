import { randomBytes } from "node:crypto";
import { eq, like } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/db";
import { entries, lifters, pushSubscriptions, workouts } from "@/db/schema";
import { adoptZone, lifterEntry, lifterZone } from "./entry";
import { signSession } from "./session";
import { noteMeta } from "./zone";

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

  it("an old workout's page written today: its card says the workout's title and start, not today", async () => {
    const start = new Date("2026-12-09T23:00:00Z"); // 3:00 PM on Dec 9 in LA
    await db.insert(workouts).values({ lifterId: plain, id: "w-old", startTime: start, data: { title: "Chest Day" } });
    const [page] = await db.insert(entries).values({ ...row, lifterId: plain, kind: "entry", workoutId: "w-old", createdAt: new Date("2026-12-23T18:00:00Z") }).returning();
    const entry = (await lifterEntry(signSession(plain), page.id, "America/Los_Angeles"))!;
    expect(entry).toMatchObject({ title: "Chest Day", startTime: start });
    expect(noteMeta(entry, entry.timeZone)).toBe("Chest Day ·\u00a03:00\u00a0PM");
  });
});

describe("adoptZone", () => {
  it("a conta migrada sem push sai do UTC: a 1ª visita com o cookie grava o fuso e põe as notas nos dias dele; depois não mexe mais", async () => {
    const id = await newLifter();
    // 19h in LA on Dec 19 is 03h UTC on Dec 20: the migration put it on the 20th.
    const [{ id: note }] = await db.insert(entries).values({ ...row, lifterId: id, kind: "note", createdAt: new Date("2026-12-20T03:00:00Z"), day: "2026-12-20" }).returning({ id: entries.id });
    await adoptZone(id, "America/Los_Angeles");
    expect((await db.select().from(entries).where(eq(entries.id, note)))[0].day).toBe("2026-12-19");
    expect((await db.select().from(lifters).where(eq(lifters.id, id)))[0].timeZone).toBe("America/Los_Angeles");

    // A zone is saved now: another browser's zone changes nothing here (markSeen keeps it fresh instead).
    await adoptZone(id, "Asia/Tokyo");
    expect((await db.select().from(entries).where(eq(entries.id, note)))[0].day).toBe("2026-12-19");
    expect((await db.select().from(lifters).where(eq(lifters.id, id)))[0].timeZone).toBe("America/Los_Angeles");
  });

  it("com push, o fuso do push manda: nada muda", async () => {
    const id = await newLifter();
    await db.insert(pushSubscriptions).values({ endpoint: `https://push.test/${randomBytes(4).toString("hex")}`, lifterId: id, p256dh: "k", auth: "a", timeZone: "UTC" });
    const [{ id: note }] = await db.insert(entries).values({ ...row, lifterId: id, kind: "note", createdAt: new Date("2026-12-20T03:00:00Z"), day: "2026-12-20" }).returning({ id: entries.id });
    await adoptZone(id, "America/Los_Angeles");
    expect((await db.select().from(entries).where(eq(entries.id, note)))[0].day).toBe("2026-12-20");
    expect((await db.select().from(lifters).where(eq(lifters.id, id)))[0].timeZone).toBeNull();
  });
});
