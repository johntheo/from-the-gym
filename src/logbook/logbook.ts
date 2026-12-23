import { and, asc, desc, eq, isNull } from "drizzle-orm";
import { castFacts, FEW_WORKOUTS, logbook } from "@/cast/casting";
import { db } from "@/db";
import { entries, exerciseTemplates, workouts } from "@/db/schema";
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

const logbookEntries = (lifterId: string) =>
  db
    .select({ id: entries.id, character: entries.character, role: entries.role, text: entries.text, createdAt: entries.createdAt })
    .from(entries)
    // Diary pages from the webhook carry their workoutId; a page that lands before the first visit isn't the Logbook.
    .where(and(eq(entries.lifterId, lifterId), eq(entries.kind, "entry"), isNull(entries.workoutId)))
    .orderBy(asc(entries.createdAt), asc(entries.id))
    .limit(3);

/**
 * Returns the lifter's Logbook, writing it from the workout cache the first time.
 * The Logbook is the lifter's first entries; later diary pages come after it.
 * shortcut: a 1–3 workout Logbook isn't rewritten when more workouts arrive; the diary pages (#44) take over from there.
 * shortcut: two tabs opening at once can both write it; we only ever show the first 3, so it's just extra rows.
 */
export async function ensureLogbook(lifterId: string, llm: Llm | null = openRouterLlm()) {
  const existing = await logbookEntries(lifterId);
  const ws = await db.select({ data: workouts.data }).from(workouts).where(eq(workouts.lifterId, lifterId));
  const workoutCount = ws.length;
  if (existing.length || !workoutCount) return { workoutCount, entries: existing };

  const ts = await db.select({ data: exerciseTemplates.data }).from(exerciseTemplates).where(eq(exerciseTemplates.lifterId, lifterId));
  const input: FactsInput = { workouts: ws.map((w) => w.data as HevyWorkout), templates: ts.map((t) => t.data as HevyExerciseTemplate), now: new Date() };
  const castings = logbookCastings(input);
  const timed = llm && withDeadline(llm, Date.now() + LLM_BUDGET_MS);
  await saveWritings(lifterId, await writeAll(castings, extractFacts(input), "entry", timed));
  return { workoutCount, entries: await logbookEntries(lifterId) };
}

/** Caixa de recados: every note written to the lifter, newest first. Filled by #40. */
export const recados = (lifterId: string) =>
  db
    .select({ id: entries.id, character: entries.character, text: entries.text, createdAt: entries.createdAt })
    .from(entries)
    .where(and(eq(entries.lifterId, lifterId), eq(entries.kind, "note")))
    .orderBy(desc(entries.createdAt));
