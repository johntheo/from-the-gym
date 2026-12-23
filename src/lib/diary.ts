import { and, count, desc, eq } from "drizzle-orm";
import { castFacts } from "@/cast/casting";
import { db } from "@/db";
import { entries, exerciseTemplates, workouts } from "@/db/schema";
import { extractFacts } from "@/facts/facts";
import type { HevyExerciseTemplate, HevyWorkout } from "@/facts/hevy";
import { openRouterLlm, write, saveWritings, type Llm, type Written } from "@/writer/writer";
import { dayKey, MAX_PER_DAY } from "./days";
import { lifterZone } from "./entry";
import { syncLifter } from "./hevy-sync";

/**
 * A escalação cujo tipo está há mais tempo sem aparecer, para cada texto trazer outra voz.
 * `past`: tipos já usados, do mais novo ao mais antigo. Empate (vários nunca usados) fica com o primeiro de `castings`.
 */
export function leastRecent<C extends { type: string }>(castings: C[], past: string[]): C {
  const age = (type: string) => {
    const i = past.indexOf(type);
    return i === -1 ? Infinity : i;
  };
  return castings.reduce((a, b) => (age(b.type) > age(a.type) ? b : a));
}

/** How many notes (pages and recados) the lifter has on `day`. */
export async function notesOn(lifterId: string, day: string): Promise<number> {
  const [{ n }] = await db
    .select({ n: count() })
    .from(entries)
    .where(and(eq(entries.lifterId, lifterId), eq(entries.day, day)));
  return n;
}

/**
 * Página do diário depois de um treino: sincroniza o cache, recalcula os fatos e grava uma entrada no dia do treino
 * (fuso do lifter). Escolhe a escalação cujo tipo de fato está há mais tempo sem aparecer, para cada treino trazer outra voz.
 * Null quando o histórico ainda não rende nenhum fato, quando o treino já tem página (o webhook e o primeiro diário
 * podem chegar ao mesmo) ou quando o dia já tem MAX_PER_DAY notas (páginas e recados). `workoutId` fica na entrada: é nele que a página pode ser anexada.
 * `sync: false`: o cache acabou de ser sincronizado (primeiro diário).
 */
export async function writeDiaryPage(
  lifterId: string,
  workoutId: string,
  { sync = true, llm = openRouterLlm(), timeZone }: { sync?: boolean; llm?: Llm | null; timeZone?: string } = {},
): Promise<Written | null> {
  if (sync) await syncLifter(lifterId);
  const [done] = await db.select({ id: entries.id }).from(entries).where(and(eq(entries.lifterId, lifterId), eq(entries.workoutId, workoutId))).limit(1);
  if (done) return null;
  const [ws, ts, past, zone] = await Promise.all([
    db.select({ id: workouts.id, startTime: workouts.startTime, data: workouts.data }).from(workouts).where(eq(workouts.lifterId, lifterId)),
    db.select({ data: exerciseTemplates.data }).from(exerciseTemplates).where(eq(exerciseTemplates.lifterId, lifterId)),
    db.select({ type: entries.type }).from(entries).where(eq(entries.lifterId, lifterId)).orderBy(desc(entries.createdAt)),
    lifterZone(lifterId, timeZone),
  ]);
  const day = dayKey(ws.find((w) => w.id === workoutId)?.startTime ?? new Date(), zone);
  if ((await notesOn(lifterId, day)) >= MAX_PER_DAY) return null;
  const templates = ts.map((t) => t.data as HevyExerciseTemplate);
  const facts = extractFacts({ workouts: ws.map((w) => w.data as HevyWorkout), templates, now: new Date() });
  const castings = castFacts(facts, templates);
  if (!castings.length) return null;

  const casting = leastRecent(castings, past.map((p) => p.type));
  const page = await write(casting, facts, "entry", llm);
  // Checked again on save: another note may have filled the day while this one was being written.
  return (await saveWritings(lifterId, [page], { workoutId, day })).length ? page : null;
}
