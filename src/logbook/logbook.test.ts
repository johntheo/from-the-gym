import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { db } from "@/db";
import { entries, lifters, workouts } from "@/db/schema";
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
    const feed = await diaryFeed(id, 2);
    expect(feed.days.map((d) => d.day)).toEqual(["2026-12-23", "2026-11-24"]);
    expect(feed.days[0].notes.map((n) => n.kind)).toEqual(["entry", "note", "note", "note"]);
    expect(feed.days[0].notes[0]).toMatchObject({ title: "Chest Day", readAt: null });
    expect(feed.more).toBe(true);
    expect((await diaryFeed(id, FEED_DAYS)).more).toBe(false);
    await db.delete(lifters).where(eq(lifters.id, id));
  });
});

afterAll(() => db.$client.end());
