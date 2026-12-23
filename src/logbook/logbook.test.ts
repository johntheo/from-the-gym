import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { db } from "@/db";
import { entries, lifters, pushSubscriptions, workouts } from "@/db/schema";
import { lifterZone } from "@/lib/entry";
import { noteMeta } from "@/lib/zone";
import { emptyAccount } from "@/facts/personas/empty-account";
import { januaryGhost } from "@/facts/personas/january-ghost";
import { newAccount } from "@/facts/personas/new-account";
import { diaryFeed, exampleLogbook, FEED_DAYS, logbookCastings } from "./logbook";

describe("escolha dos bilhetes", () => {
  it("0 treinos: nenhum bilhete", () => {
    expect(logbookCastings(emptyAccount)).toEqual([]);
  });

  it("1 a 3 treinos: no máximo 2 bilhetes", () => {
    const picked = logbookCastings(newAccount);
    expect(picked.length).toBeGreaterThan(0);
    expect(picked.length).toBeLessThanOrEqual(2);
  });

  it("história longa: 3 bilhetes de 3 personagens e tipos diferentes", () => {
    const picked = logbookCastings(januaryGhost);
    expect(picked).toHaveLength(3);
    expect(new Set(picked.map((c) => c.character)).size).toBe(3);
    expect(new Set(picked.map((c) => c.type)).size).toBe(3);
  });
});

describe("diário de exemplo", () => {
  it("é o January Ghost, com 3 bilhetes de texto pronto", () => {
    const ex = exampleLogbook();
    expect(ex).toHaveLength(3);
    expect(ex.every((e) => e.source === "fallback" && e.text.length > 0)).toBe(true);
  });
});

describe("diário por dia", () => {
  it("os dias mais novos com nota, todas as notas do dia com o treino primeiro, título do treino; `more` quando há mais antigo", async () => {
    const [{ id }] = await db
      .insert(lifters)
      .values({ hevyUserId: `feedtest-${Date.now()}`, username: "f", accessToken: "x", refreshToken: "x", accessTokenExpiresAt: new Date() })
      .returning({ id: lifters.id });
    const now = new Date("2026-12-23T12:00:00Z");
    await db.insert(workouts).values({ lifterId: id, id: `feed-${id}`, startTime: new Date("2026-12-23T08:00:00Z"), data: { title: "Chest Day" } });
    const row = { lifterId: id, fact: "f", type: "t", character: "the-locker", role: "noir", text: "x", source: "fallback" } as const;
    const at = (m: number) => new Date(now.getTime() - m * 60_000);
    await db.insert(entries).values([
      { ...row, kind: "note", day: "2026-12-23", createdAt: at(50) },
      { ...row, kind: "note", day: "2026-12-23", createdAt: at(40) },
      { ...row, kind: "note", day: "2026-12-23", createdAt: at(30) },
      { ...row, kind: "entry", day: "2026-12-23", createdAt: at(10), workoutId: `feed-${id}` },
      { ...row, kind: "entry", day: "2026-11-24", createdAt: at(60 * 24 * 29) },
      { ...row, kind: "entry", day: "2026-11-23", createdAt: at(60 * 24 * 30) },
    ]);
    const feed = await diaryFeed(id, "UTC", 2);
    expect(feed.days.map((d) => d.day)).toEqual(["2026-12-23", "2026-11-24"]);
    expect(feed.days[0].notes.map((n) => n.kind)).toEqual(["entry", "note", "note", "note"]);
    expect(feed.days[0].notes[0]).toMatchObject({ title: "Chest Day", readAt: null });
    expect(feed.more).toBe(true);
    expect((await diaryFeed(id, "UTC", FEED_DAYS)).more).toBe(false);
    await db.delete(lifters).where(eq(lifters.id, id));
  });

  // QA 57: the day stored when the page was written can be another zone's; the feed buckets by the zone it shows.
  const lateNight = async (timeZone: string | null, startTime: Date, stored: string) => {
    const [{ id }] = await db
      .insert(lifters)
      .values({ hevyUserId: `feedzone-${Date.now()}-${Math.random()}`, username: "z", accessToken: "x", refreshToken: "x", accessTokenExpiresAt: new Date(), timeZone })
      .returning({ id: lifters.id });
    await db.insert(workouts).values({ lifterId: id, id: `late-${id}`, startTime, data: { title: "Late Night" } });
    await db.insert(entries).values({
      lifterId: id, fact: "f", type: "t", character: "the-locker", role: "noir", text: "x", source: "fallback",
      kind: "entry", workoutId: `late-${id}`, day: stored, createdAt: startTime,
    });
    return id;
  };

  it("sem push, salvo em Los Angeles, navegador em São Paulo: o treino das 23:50 de 22/12 (LA) fica em 23/12", async () => {
    const id = await lateNight("America/Los_Angeles", new Date("2026-12-23T07:50:00Z"), "2026-12-22");
    const feed = await diaryFeed(id, await lifterZone(id, "America/Sao_Paulo"));
    expect(feed.days.map((d) => d.day)).toEqual(["2026-12-23"]);
    expect(feed.days[0].notes[0].title).toBe("Late Night");
    await db.delete(lifters).where(eq(lifters.id, id));
  });

  it("com push em Tóquio: o dia é o de Tóquio, não o salvo", async () => {
    const id = await lateNight(null, new Date("2026-12-22T15:30:00Z"), "2026-12-22");
    await db.insert(pushSubscriptions).values({ endpoint: `https://push.test/${id}`, lifterId: id, p256dh: "x", auth: "x", timeZone: "Asia/Tokyo" });
    const feed = await diaryFeed(id, await lifterZone(id, "America/Sao_Paulo"));
    expect(feed.days.map((d) => d.day)).toEqual(["2026-12-23"]);
    await db.delete(lifters).where(eq(lifters.id, id));
  });

  it("QA 58: treino apagado na Hevy: a página fica no dia salvo, não pula para o dia em que foi escrita", async () => {
    const id = await lateNight("America/Los_Angeles", new Date("2026-12-19T18:00:00Z"), "2026-12-19");
    await db.update(entries).set({ createdAt: new Date("2026-12-23T19:06:00Z") }).where(eq(entries.lifterId, id));
    await db.delete(workouts).where(eq(workouts.lifterId, id));
    const feed = await diaryFeed(id, await lifterZone(id));
    expect(feed.days.map((d) => d.day)).toEqual(["2026-12-19"]);
    expect(noteMeta(feed.days[0].notes[0], "America/Los_Angeles")).toBe("Your logbook ·\u00a011:06\u00a0AM");
    await db.delete(lifters).where(eq(lifters.id, id));
  });

  it("QA 59: treino apagado, dia salvo em Tóquio, lido em LA: fica no dia em que foi escrita em LA, nunca acima do Today", async () => {
    const id = await lateNight("Asia/Tokyo", new Date("2026-12-23T17:00:00Z"), "2026-12-24");
    await db.delete(workouts).where(eq(workouts.lifterId, id));
    const feed = await diaryFeed(id, await lifterZone(id, "America/Los_Angeles"));
    expect(feed.days.map((d) => d.day)).toEqual(["2026-12-23"]);
    expect(noteMeta(feed.days[0].notes[0], "America/Los_Angeles")).toBe("Your logbook ·\u00a09:00\u00a0AM");
    await db.delete(lifters).where(eq(lifters.id, id));
  });
});

afterAll(() => db.$client.end());
