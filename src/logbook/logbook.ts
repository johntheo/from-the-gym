import { and, asc, count, desc, eq, isNotNull, isNull } from "drizzle-orm";
import { castFacts, FEW_WORKOUTS, logbook } from "@/cast/casting";
import { db } from "@/db";
import { entries, exerciseTemplates, lifters, workouts } from "@/db/schema";
import { extractFacts, type FactsInput } from "@/facts/facts";
import type { HevyExerciseTemplate, HevyWorkout } from "@/facts/hevy";
import { januaryGhost } from "@/facts/personas/january-ghost";
import { fallbackText, openRouterLlm, saveWritings, writeAll, type Llm } from "@/writer/writer";

// The whole Logbook must show up in < 10 s after connecting; sync + LLM share that, so the LLM gets 6 s.
const LLM_BUDGET_MS = 6_000;

export function logbookCastings(input: FactsInput) {
  if (!input.workouts.length) return [];
  const picked = logbook(castFacts(extractFacts(input), input.templates));
  return input.workouts.length <= FEW_WORKOUTS ? picked.slice(0, 2) : picked;
}

/** Example diary (January Ghost), ready-made text only: no LLM call per visitor. */
export function exampleLogbook() {
  const facts = extractFacts(januaryGhost);
  return logbookCastings(januaryGhost).map((c) => ({ ...c, text: fallbackText(c, facts, "entry"), source: "fallback" as const }));
}

/** Each LLM call rejects once the shared deadline passes; the writer then uses the ready-made text. */
export const withDeadline = (llm: Llm, deadline: number): Llm => (prompt) => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("LLM deadline")), Math.max(0, deadline - Date.now()));
  });
  return Promise.race([llm(prompt), late]).finally(() => clearTimeout(timer));
};

const isLogbook = (lifterId: string) =>
  // Diary pages from the webhook carry their workoutId; a page that lands before the first visit isn't the Logbook.
  and(eq(entries.lifterId, lifterId), eq(entries.kind, "entry"), isNull(entries.workoutId));

const logbookEntries = (lifterId: string) =>
  db
    .select({ id: entries.id, character: entries.character, role: entries.role, text: entries.text, createdAt: entries.createdAt })
    .from(entries)
    .where(isLogbook(lifterId))
    .orderBy(asc(entries.createdAt), asc(entries.id))
    .limit(3);

/**
 * Returns the lifter's Logbook, writing it from the workout cache the first time.
 * The Logbook is the lifter's first entries; later diary pages come after it.
 * A short Logbook (1–3 workouts get at most 2 bilhetes) is written again once the history gives more bilhetes,
 * so a lifter who started small ends up with the same full Logbook as everyone else. The old bilhetes are rewritten in
 * place (same id): a shared /entries/:id link keeps opening, now with the new text.
 */
export async function ensureLogbook(lifterId: string, llm: Llm | null = openRouterLlm()) {
  const existing = await logbookEntries(lifterId);
  const ws = await db.select({ data: workouts.data }).from(workouts).where(eq(workouts.lifterId, lifterId));
  const workoutCount = ws.length;
  if (existing.length >= 3 || !workoutCount) return { workoutCount, entries: existing };

  const ts = await db.select({ data: exerciseTemplates.data }).from(exerciseTemplates).where(eq(exerciseTemplates.lifterId, lifterId));
  const input: FactsInput = { workouts: ws.map((w) => w.data as HevyWorkout), templates: ts.map((t) => t.data as HevyExerciseTemplate), now: new Date() };
  const castings = logbookCastings(input);
  if (castings.length <= existing.length) return { workoutCount, entries: existing };
  const timed = llm && withDeadline(llm, Date.now() + LLM_BUDGET_MS);
  const written = await writeAll(castings, extractFacts(input), "entry", timed);
  // Lifter row locked: two tabs rewriting at once can't mix their bilhetes. The second finds the first's and stops.
  await db.transaction(async (tx) => {
    await tx.select({ id: lifters.id }).from(lifters).where(eq(lifters.id, lifterId)).for("update");
    const now = await tx.select({ id: entries.id }).from(entries).where(isLogbook(lifterId));
    if (now.length !== existing.length) return;
    for (const [i, { id }] of existing.entries()) {
      const { casting: { fact, type, character, role }, text, source } = written[i];
      await tx.update(entries).set({ fact, type, character, role, text, source }).where(eq(entries.id, id));
    }
    await saveWritings(lifterId, written.slice(existing.length), {}, tx);
  });
  return { workoutCount, entries: await logbookEntries(lifterId) };
}

/** Diary pages the webhook wrote after workouts, newest first. Each links to its page (card, share, add to Hevy). */
// shortcut: the newest 12 only (the home says so); add an archive page if lifters miss older ones.
export const PAGES_SHOWN = 12;

export async function diaryPages(lifterId: string) {
  const isPage = and(eq(entries.lifterId, lifterId), eq(entries.kind, "entry"), isNotNull(entries.workoutId));
  const [pages, [{ total }]] = await Promise.all([
    db
      .select({ id: entries.id, character: entries.character, role: entries.role, text: entries.text, createdAt: entries.createdAt })
      .from(entries)
      .where(isPage)
      .orderBy(desc(entries.createdAt))
      .limit(PAGES_SHOWN),
    db.select({ total: count() }).from(entries).where(isPage),
  ]);
  return { pages, total };
}

/** Caixa de recados: every note written to the lifter, newest first. Filled by #40. */
export const recados = (lifterId: string) =>
  db
    .select({ id: entries.id, character: entries.character, text: entries.text, createdAt: entries.createdAt })
    .from(entries)
    .where(and(eq(entries.lifterId, lifterId), eq(entries.kind, "note")))
    .orderBy(desc(entries.createdAt));
