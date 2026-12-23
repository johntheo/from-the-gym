import { desc, eq } from "drizzle-orm";
import { castFacts } from "@/cast/casting";
import { db } from "@/db";
import { entries, exerciseTemplates, workouts } from "@/db/schema";
import { extractFacts } from "@/facts/facts";
import type { HevyExerciseTemplate, HevyWorkout } from "@/facts/hevy";
import { write, saveWritings, type Written } from "@/writer/writer";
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

/**
 * Página do diário depois de um treino: sincroniza o cache, recalcula os fatos e grava uma entrada.
 * Escolhe a escalação cujo tipo de fato está há mais tempo sem aparecer, para cada treino trazer outra voz.
 * Null quando o histórico ainda não rende nenhum fato. `workoutId` fica na entrada: é nele que a página pode ser anexada.
 */
export async function writeDiaryPage(lifterId: string, workoutId: string): Promise<Written | null> {
  await syncLifter(lifterId);
  const [ws, ts, past] = await Promise.all([
    db.select({ data: workouts.data }).from(workouts).where(eq(workouts.lifterId, lifterId)),
    db.select({ data: exerciseTemplates.data }).from(exerciseTemplates).where(eq(exerciseTemplates.lifterId, lifterId)),
    db.select({ type: entries.type }).from(entries).where(eq(entries.lifterId, lifterId)).orderBy(desc(entries.createdAt)),
  ]);
  const templates = ts.map((t) => t.data as HevyExerciseTemplate);
  const facts = extractFacts({ workouts: ws.map((w) => w.data as HevyWorkout), templates, now: new Date() });
  const castings = castFacts(facts, templates);
  if (!castings.length) return null;

  const casting = leastRecent(castings, past.map((p) => p.type));
  const page = await write(casting, facts, "entry");
  await saveWritings(lifterId, [page], { workoutId });
  return page;
}
