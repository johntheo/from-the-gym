import { desc, eq } from "drizzle-orm";
import { castFacts } from "@/cast/casting";
import { db } from "@/db";
import { entries, exerciseTemplates, workouts } from "@/db/schema";
import { extractFacts } from "@/facts/facts";
import type { HevyExerciseTemplate, HevyWorkout } from "@/facts/hevy";
import { write, saveWritings, type Written } from "@/writer/writer";
import { syncLifter } from "./hevy-sync";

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

  // `past` vem do mais novo ao mais antigo: índice maior = usado há mais tempo; nunca usado = Infinity.
  // Empate (vários nunca usados) fica com o primeiro na ordem de prioridade do castFacts.
  const age = (type: string) => {
    const i = past.findIndex((p) => p.type === type);
    return i === -1 ? Infinity : i;
  };
  const casting = castings.reduce((a, b) => (age(b.type) > age(a.type) ? b : a));

  const page = await write(casting, facts, "entry");
  await saveWritings(lifterId, [page], workoutId);
  return page;
}
