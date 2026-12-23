import { randomBytes } from "node:crypto";
import { eq, like } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/db";
import { entries, lifters, pushSubscriptions, workouts } from "@/db/schema";
import { adoptZone, lifterEntry, lifterZone } from "./entry";
import { signSession } from "./session";
import { cardFileName } from "@/cards/file-name";
import { dayOf, noteAt, noteMeta } from "./zone";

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
    // The page, card and file name use the feed's zone (QA 57): the saved one without the cookie, too.
    expect((await lifterEntry(signSession(plain), b.id))?.timeZone).toBe("Asia/Tokyo");
    for (const cookie of [undefined, "America/Sao_Paulo", "Mars/Olympus"])
      expect((await lifterEntry(signSession(plain), b.id, cookie))?.timeZone).toBe(await lifterZone(plain, cookie));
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

  it("QA 57: no push, LA saved, no tz cookie: the page, card and file say Dec 22, 11:50 PM, like the feed", async () => {
    const la = await newLifter();
    await db.update(lifters).set({ timeZone: "America/Los_Angeles" }).where(eq(lifters.id, la));
    const start = new Date("2026-12-23T07:50:00Z"); // 11:50 PM on Dec 22 in LA
    await db.insert(workouts).values({ lifterId: la, id: "w-late", startTime: start, data: { title: "Late Night" } });
    const [page] = await db.insert(entries).values({ ...row, lifterId: la, kind: "entry", workoutId: "w-late" }).returning();
    const entry = (await lifterEntry(signSession(la), page.id))!;
    expect(dayOf(noteAt(entry), entry.timeZone)).toBe("December 22");
    expect(noteMeta(entry, entry.timeZone)).toBe("Late Night ·\u00a011:50\u00a0PM");
    expect(cardFileName(entry, "1x1")).toContain("-2026-12-22-");
  });

  it("QA 58: its workout deleted in Hevy: the page, card and file keep the stored day, at the time it was written", async () => {
    const la = await newLifter();
    await db.update(lifters).set({ timeZone: "America/Los_Angeles" }).where(eq(lifters.id, la));
    // Written Dec 23, 11:06 AM in LA, for a Dec 19 workout since deleted: no workouts row.
    const [page] = await db.insert(entries).values({ ...row, lifterId: la, kind: "entry", workoutId: "w-gone", day: "2026-12-19", createdAt: new Date("2026-12-23T19:06:00Z") }).returning();
    const entry = (await lifterEntry(signSession(la), page.id))!;
    expect(dayOf(noteAt(entry), entry.timeZone)).toBe("December 19");
    expect(noteMeta(entry, entry.timeZone)).toBe("Your logbook ·\u00a011:06\u00a0AM");
    expect(cardFileName(entry, "1x1")).toContain("-2026-12-19-");
    // The same page in São Paulo (tz cookie) and with push in Tokyo: still Dec 19.
    expect(dayOf(noteAt((await lifterEntry(signSession(la), page.id, "America/Sao_Paulo"))!), "America/Sao_Paulo")).toBe("December 19");
    await db.insert(pushSubscriptions).values({ endpoint: `https://push.test/${la}`, lifterId: la, p256dh: "k", auth: "a", timeZone: "Asia/Tokyo" });
    const tokyo = (await lifterEntry(signSession(la), page.id, "America/Sao_Paulo"))!;
    expect([tokyo.timeZone, dayOf(noteAt(tokyo), tokyo.timeZone)]).toEqual(["Asia/Tokyo", "December 19"]);
  });

  it("QA 59: workout deleted, day stored in Tokyo, read in LA: never in the future, at the time it was written", async () => {
    const tokyo = await newLifter();
    await db.update(lifters).set({ timeZone: "Asia/Tokyo" }).where(eq(lifters.id, tokyo));
    // Written Dec 24, 2:00 AM in Tokyo = Dec 23, 9:00 AM in LA.
    const written = new Date("2026-12-23T17:00:00Z");
    const [page] = await db.insert(entries).values({ ...row, lifterId: tokyo, kind: "entry", workoutId: "w-gone", day: "2026-12-24", createdAt: written }).returning();
    const entry = (await lifterEntry(signSession(tokyo), page.id, "America/Los_Angeles"))!;
    expect(entry.timeZone).toBe("America/Los_Angeles");
    expect(noteAt(entry).getTime()).toBeLessThanOrEqual(written.getTime());
    expect(dayOf(noteAt(entry), entry.timeZone)).toBe("December 23");
    expect(noteMeta(entry, entry.timeZone)).toBe("Your logbook ·\u00a09:00\u00a0AM");
    expect(cardFileName(entry, "1x1")).toContain("-2026-12-23-");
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
