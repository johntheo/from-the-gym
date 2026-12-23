import { eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import { FEW_WORKOUTS } from "@/cast/casting";
import { db } from "@/db";
import { entries, exerciseTemplates, lifters, workouts } from "@/db/schema";
import { emptyAccount } from "@/facts/personas/empty-account";
import { januaryGhost } from "@/facts/personas/january-ghost";
import { newAccount } from "@/facts/personas/new-account";
import { lifterEntry } from "@/lib/entry";
import { signSession } from "@/lib/session";
import type { Llm } from "@/writer/writer";
import { ensureLogbook, exampleLogbook, logbookCastings, withDeadline } from "./logbook";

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

describe("prazo da LLM", () => {
  it("desiste depois do prazo, e o escritor cai no texto pronto", async () => {
    const slow: Llm = () => new Promise((r) => setTimeout(() => r("late"), 1000));
    await expect(withDeadline(slow, Date.now() + 20)({ system: "", user: "" })).rejects.toThrow(/deadline/);
  });
});

describe("ensureLogbook", () => {
  it("escreve uma vez a partir do cache e depois só lê", async () => {
    const [{ id }] = await db
      .insert(lifters)
      .values({ hevyUserId: `logbook-${crypto.randomUUID()}`, username: "ghost", accessToken: "x", refreshToken: "x", accessTokenExpiresAt: new Date() })
      .returning({ id: lifters.id });
    await db.insert(workouts).values(januaryGhost.workouts.map((w) => ({ lifterId: id, id: w.id, startTime: new Date(w.start_time), data: w })));
    await db.insert(exerciseTemplates).values(januaryGhost.templates.map((t) => ({ lifterId: id, id: t.id, data: t })));

    const first = await ensureLogbook(id, null);
    expect(first.workoutCount).toBe(januaryGhost.workouts.length);
    expect(first.entries).toHaveLength(3);

    const again = await ensureLogbook(id, null);
    expect(again.entries.map((e) => e.id)).toEqual(first.entries.map((e) => e.id));
    expect(await db.select().from(entries).where(eq(entries.lifterId, id))).toHaveLength(3);

    await db.delete(lifters).where(eq(lifters.id, id));
  });

  it("página do webhook antes da primeira visita: o Logbook ainda sai inteiro", async () => {
    const [{ id }] = await db
      .insert(lifters)
      .values({ hevyUserId: `logbook-${crypto.randomUUID()}`, username: "ghost", accessToken: "x", refreshToken: "x", accessTokenExpiresAt: new Date() })
      .returning({ id: lifters.id });
    await db.insert(workouts).values(januaryGhost.workouts.map((w) => ({ lifterId: id, id: w.id, startTime: new Date(w.start_time), data: w })));
    await db.insert(entries).values({ lifterId: id, kind: "entry", fact: "longestGap", type: "longestGap", character: "the-locker", role: "noir", text: "From the webhook.", source: "fallback", workoutId: "from-webhook" });

    const { entries: logbook } = await ensureLogbook(id, null);
    expect(logbook).toHaveLength(3);
    expect(logbook.map((e) => e.text)).not.toContain("From the webhook.");

    await db.delete(lifters).where(eq(lifters.id, id));
  });

  it("Logbook de 1 a 3 treinos é reescrito quando chegam mais treinos (fica igual ao dos demais)", async () => {
    const [{ id }] = await db
      .insert(lifters)
      .values({ hevyUserId: `logbook-${crypto.randomUUID()}`, username: "ghost", accessToken: "x", refreshToken: "x", accessTokenExpiresAt: new Date() })
      .returning({ id: lifters.id });
    const rows = januaryGhost.workouts.map((w) => ({ lifterId: id, id: w.id, startTime: new Date(w.start_time), data: w }));
    await db.insert(exerciseTemplates).values(januaryGhost.templates.map((t) => ({ lifterId: id, id: t.id, data: t })));
    await db.insert(workouts).values(rows.slice(0, FEW_WORKOUTS));
    const few = await ensureLogbook(id, null);
    expect(few.entries.length).toBeGreaterThan(0);
    expect((await ensureLogbook(id, null)).entries).toEqual(few.entries); // same history: not rewritten

    await db.insert(workouts).values(rows.slice(FEW_WORKOUTS));
    const full = await ensureLogbook(id, null);
    expect(full.entries).toHaveLength(3);
    // Rewritten in place: the old bilhetes keep their ids, so a shared /entries/:id link still opens.
    expect(full.entries.slice(0, few.entries.length).map((e) => e.id)).toEqual(few.entries.map((e) => e.id));
    vi.stubEnv("SESSION_SECRET", "session-secret-de-teste");
    const session = signSession(id);
    for (const e of few.entries) expect(await lifterEntry(session, e.id)).toMatchObject({ id: e.id, text: full.entries.find((f) => f.id === e.id)!.text });
    vi.unstubAllEnvs();
    expect(await db.select().from(entries).where(eq(entries.lifterId, id))).toHaveLength(3);

    await db.delete(lifters).where(eq(lifters.id, id));
  });

  it("conta vazia: nada escrito", async () => {
    const [{ id }] = await db
      .insert(lifters)
      .values({ hevyUserId: `logbook-${crypto.randomUUID()}`, username: "empty", accessToken: "x", refreshToken: "x", accessTokenExpiresAt: new Date() })
      .returning({ id: lifters.id });
    expect(await ensureLogbook(id, null)).toEqual({ workoutCount: 0, entries: [] });
    await db.delete(lifters).where(eq(lifters.id, id));
  });
});
