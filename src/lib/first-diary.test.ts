import { randomBytes } from "node:crypto";
import { eq, inArray, like } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { db } from "@/db";
import { entries, exerciseTemplates, lifters, webhookDeliveries, workouts } from "@/db/schema";
import { benchBro } from "@/facts/personas/bench-bro";
import { dayKey } from "./days";
import { claimDelivery } from "./deliveries";
import { deleteLifter } from "./hevy-oauth";
import { saveWritings, write } from "@/writer/writer";
import { claimFirstDiary, FIRST_DIARY_MS, firstDiaryPlan, writeFirstDiary } from "./first-diary";

const DAY = 86_400_000;
const ids: string[] = [];

/** Bench Bro's workouts moved to `daysAgo`, with ids of their own (the delivery id is global). */
async function lifter(daysAgo: number[]) {
  const [{ id }] = await db
    .insert(lifters)
    .values({ hevyUserId: `firsttest-${randomBytes(4).toString("hex")}`, username: "f", accessToken: "x", refreshToken: "x", accessTokenExpiresAt: new Date() })
    .returning({ id: lifters.id });
  const ws = daysAgo.map((d, i) => {
    const w = { ...benchBro.workouts[i], id: `first-${randomBytes(6).toString("hex")}`, start_time: new Date(Date.now() - d * DAY).toISOString() };
    ids.push(w.id);
    return w;
  });
  if (ws.length) await db.insert(workouts).values(ws.map((w) => ({ lifterId: id, id: w.id, startTime: new Date(w.start_time), data: w })));
  await db.insert(exerciseTemplates).values(benchBro.templates.map((t) => ({ lifterId: id, id: t.id, data: t })));
  return { id, workoutIds: ws.map((w) => w.id) };
}
const notesOf = (lifterId: string) => db.select().from(entries).where(eq(entries.lifterId, lifterId));

afterAll(async () => {
  await db.delete(lifters).where(like(lifters.hevyUserId, "firsttest-%"));
  if (ids.length) await db.delete(webhookDeliveries).where(inArray(webhookDeliveries.workoutId, ids));
  await db.$client.end();
});

describe("primeiro diário", () => {
  it("um só escreve: o segundo pedido só ganha depois que o primeiro morreu (FIRST_DIARY_MS)", async () => {
    const { id } = await lifter([1]);
    const now = new Date();
    expect(await claimFirstDiary(id, now)).toBe(true);
    expect(await claimFirstDiary(id, new Date(now.getTime() + 1000))).toBe(false);
    expect(await claimFirstDiary(id, new Date(now.getTime() + FIRST_DIARY_MS + 1000))).toBe(true);
    await db.update(lifters).set({ diaryReadyAt: new Date() }).where(eq(lifters.id, id));
    expect(await claimFirstDiary(id, new Date(now.getTime() + 2 * FIRST_DIARY_MS + 2000))).toBe(false);
  });

  it("hoje (recado da The Locker) + os últimos 5 dias com treino, não lidos, cada um no seu dia; rodar de novo não duplica", async () => {
    const { id } = await lifter([1, 2, 4, 6, 8, 10, 12]);
    const plan = await firstDiaryPlan(id, "UTC");
    expect(plan.days).toHaveLength(6);
    expect(plan.days[0]).toMatchObject({ day: dayKey(new Date(), "UTC"), character: "the-locker", written: false });
    expect(plan.days.every((d) => !d.written)).toBe(true);

    await writeFirstDiary(id, "UTC", null);
    const notes = await notesOf(id);
    expect(notes).toHaveLength(6);
    expect(notes.every((n) => n.readAt === null)).toBe(true);
    const today = notes.find((n) => n.kind === "note")!;
    expect(today).toMatchObject({ character: "the-locker", day: dayKey(new Date(), "UTC") });
    expect(new Set(notes.map((n) => n.day))).toEqual(new Set(plan.days.map((d) => d.day)));
    // The placeholders named who'd write each day.
    for (const d of plan.days.slice(1)) expect(notes.find((n) => n.day === d.day)?.character).toBe(d.character);
    expect((await db.select().from(lifters).where(eq(lifters.id, id)))[0].diaryReadyAt).not.toBeNull();
    expect((await firstDiaryPlan(id, "UTC")).days.every((d) => d.written)).toBe(true);

    await writeFirstDiary(id, "UTC", null);
    expect(await notesOf(id)).toHaveLength(6);
  });

  it("cada página cai no dia do fuso da pessoa, não no do servidor", async () => {
    const { id, workoutIds } = await lifter([2]);
    // Noon UTC is already 2 AM the next day in Kiritimati (UTC+14): the UTC day would be wrong.
    const start = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate() - 2, 12));
    await db.update(workouts).set({ startTime: start }).where(eq(workouts.id, workoutIds[0]));
    await writeFirstDiary(id, "Pacific/Kiritimati", null);
    const page = (await notesOf(id)).find((n) => n.workoutId === workoutIds[0])!;
    expect(page.day).toBe(dayKey(start, "Pacific/Kiritimati"));
    expect((await firstDiaryPlan(id, "Pacific/Kiritimati")).days.every((d) => d.written)).toBe(true);
  });

  it("um dia que não sai não para os outros, e o diário fica pronto", async () => {
    const { id, workoutIds } = await lifter([1, 2, 3]);
    // The webhook took this workout already and is still on it: the first diary leaves it to the queue.
    await claimDelivery(id, workoutIds[1]);
    await writeFirstDiary(id, "UTC", null);
    const notes = await notesOf(id);
    expect(notes.map((n) => n.workoutId).sort()).toEqual([null, workoutIds[0], workoutIds[2]].sort());
    expect((await db.select().from(lifters).where(eq(lifters.id, id)))[0].diaryReadyAt).not.toBeNull();
  });

  it("sem treino: nada a escrever, e pronto", async () => {
    const { id } = await lifter([]);
    await writeFirstDiary(id, "UTC", null);
    expect(await notesOf(id)).toHaveLength(0);
    expect((await db.select().from(lifters).where(eq(lifters.id, id)))[0].diaryReadyAt).not.toBeNull();
  });

  it("QA 52: Disconnect e Connect de novo com a mesma conta Hevy escreve o diário inteiro outra vez (3 dias + hoje)", async () => {
    const first = await lifter([1, 2, 3]);
    await writeFirstDiary(first.id, "UTC", null);
    expect(await notesOf(first.id)).toHaveLength(4);
    const [{ hevyUserId }] = await db.select({ hevyUserId: lifters.hevyUserId }).from(lifters).where(eq(lifters.id, first.id));
    const ws = await db.select().from(workouts).where(eq(workouts.lifterId, first.id));
    const ts = await db.select().from(exerciseTemplates).where(eq(exerciseTemplates.lifterId, first.id));
    await deleteLifter(first.id);

    // The same Hevy account connects again: a new lifter row, the same workout ids from Hevy.
    const [{ id }] = await db.insert(lifters).values({ hevyUserId, username: "f", accessToken: "x", refreshToken: "x", accessTokenExpiresAt: new Date() }).returning({ id: lifters.id });
    await db.insert(workouts).values(ws.map((w) => ({ ...w, lifterId: id })));
    await db.insert(exerciseTemplates).values(ts.map((t) => ({ ...t, lifterId: id })));
    await writeFirstDiary(id, "UTC", null);
    const notes = await notesOf(id);
    expect(notes).toHaveLength(4);
    expect(notes.filter((n) => n.workoutId).map((n) => n.workoutId).sort()).toEqual(first.workoutIds.sort());
    // A late resend from Hevy for one of them is still a no-op.
    expect(await claimDelivery(id, first.workoutIds[0])).toBe(false);
  });

  it("QA 54: um Try again enquanto a primeira geração ainda escreve não deixa dois recados hoje", async () => {
    const { id } = await lifter([1]);
    await Promise.all([writeFirstDiary(id, "UTC", null), writeFirstDiary(id, "UTC", null)]);
    const notes = await notesOf(id);
    expect(notes.filter((n) => n.kind === "note")).toHaveLength(1);
    expect(notes).toHaveLength(2);
  });

  it("QA 53: um dia tem no máximo 3 notas de qualquer tipo, e uma página por treino, mesmo em corrida", async () => {
    const { id, workoutIds } = await lifter([1]);
    const plan = await firstDiaryPlan(id, "UTC");
    const note = await write(plan.castings[0], plan.facts, "note", null);
    const page = await write(plan.castings[0], plan.facts, "entry", null);
    const day = "2026-12-21";
    // Two recados in the morning, then two workouts race for the day: only one gets in.
    await saveWritings(id, [note], { day });
    await saveWritings(id, [note], { day });
    const results = await Promise.all([saveWritings(id, [page], { day, workoutId: "w-a" }), saveWritings(id, [page], { day, workoutId: "w-b" })]);
    expect(results.filter((r) => r.length)).toHaveLength(1);
    expect((await notesOf(id)).filter((n) => n.day === day)).toHaveLength(3);
    // The same workout twice at once (webhook resend and the first diary): one page.
    const twice = await Promise.all([saveWritings(id, [page], { day: "2026-12-20", workoutId: workoutIds[0] }), saveWritings(id, [page], { day: "2026-12-20", workoutId: workoutIds[0] })]);
    expect(twice.filter((r) => r.length)).toHaveLength(1);
  });
});
