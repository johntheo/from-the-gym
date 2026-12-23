import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { entries, exerciseTemplates, lifters, pushSubscriptions, webhookDeliveries, workouts } from "@/db/schema";
import { getAccessToken, HEVY_TIMEOUT_MS, markTokenFailed, TokenRejected } from "./hevy-oauth";

// The env override points local manual tests at a fake Hevy (never set it in production).
export const HEVY_API_URL = process.env.HEVY_API_URL || "https://api.hevyapp.com";
// O cursor volta um pouco para não perder eventos por diferença de relógio; reaplicar é idempotente.
const SINCE_OVERLAP_MS = 5 * 60_000;

type Workout = { id: string; start_time: string; updated_at: string };
type ExerciseTemplate = { id: string };
type WorkoutEvent =
  | { type: "updated"; workout: Workout }
  | { type: "deleted"; id: string; deleted_at?: string };

/** Lê todas as páginas de um endpoint paginado da Hevy. */
async function getAll<T>(token: string, path: string, key: string, pageSize: number, params: Record<string, string> = {}) {
  const items: T[] = [];
  for (let page = 1; ; page++) {
    const url = new URL(path, HEVY_API_URL);
    for (const [k, v] of Object.entries({ ...params, page: String(page), pageSize: String(pageSize) })) {
      url.searchParams.set(k, v);
    }
    const res = await fetch(url, { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(HEVY_TIMEOUT_MS) });
    // shortcut: tratamos 404 como "acabaram as páginas"; confirmar com a API real quando tivermos o client ID.
    if (res.status === 404) break;
    // 401 com access token ainda dentro da validade: o lifter revogou o acesso na Hevy.
    if (res.status === 401) throw new TokenRejected(`Hevy ${path}: HTTP 401`);
    if (!res.ok) throw new Error(`Hevy ${path}: HTTP ${res.status}`);
    const body = await res.json();
    items.push(...(body[key] as T[]));
    if (page >= body.page_count) break;
  }
  return items;
}

const workoutRow = (lifterId: string, w: Workout) => ({ lifterId, id: w.id, startTime: new Date(w.start_time), data: w });

/** Baixa todo o histórico e os exercise templates e substitui o cache do lifter. */
async function fullSync(lifterId: string, token: string) {
  const startedAt = new Date();
  const ws = await getAll<Workout>(token, "/v1/workouts", "workouts", 10);
  const ts = await getAll<ExerciseTemplate>(token, "/v1/exercise_templates", "exercise_templates", 100);

  await db.transaction(async (tx) => {
    await tx.delete(workouts).where(eq(workouts.lifterId, lifterId));
    await tx.delete(exerciseTemplates).where(eq(exerciseTemplates.lifterId, lifterId));
    // onConflictDoNothing: um sync simultâneo do mesmo lifter pode ter inserido as mesmas linhas.
    if (ws.length) await tx.insert(workouts).values(ws.map((w) => workoutRow(lifterId, w))).onConflictDoNothing();
    if (ts.length) {
      await tx.insert(exerciseTemplates).values(ts.map((t) => ({ lifterId, id: t.id, data: t }))).onConflictDoNothing();
    }
    await tx.update(lifters).set({ syncedAt: startedAt, tokenFailedAt: null }).where(eq(lifters.id, lifterId));
  });
}

/** Aplica /v1/workouts/events desde o último sync: editados são atualizados, apagados são removidos. */
async function eventsSync(lifterId: string, token: string, since: Date) {
  const startedAt = new Date();
  const events = await getAll<WorkoutEvent>(token, "/v1/workouts/events", "events", 10, {
    since: new Date(since.getTime() - SINCE_OVERLAP_MS).toISOString(),
  });
  // Ordem cronológica: se um treino foi editado e depois apagado, vale o último evento.
  const at = (e: WorkoutEvent) => Date.parse(e.type === "updated" ? e.workout.updated_at : (e.deleted_at ?? "")) || 0;
  events.sort((a, b) => at(a) - at(b));

  await db.transaction(async (tx) => {
    for (const e of events) {
      if (e.type === "deleted") {
        await tx.delete(workouts).where(and(eq(workouts.lifterId, lifterId), eq(workouts.id, e.id)));
      } else if (e.type === "updated") {
        const row = workoutRow(lifterId, e.workout);
        await tx
          .insert(workouts)
          .values(row)
          .onConflictDoUpdate({ target: [workouts.lifterId, workouts.id], set: { startTime: row.startTime, data: row.data } });
      }
    }
    await tx.update(lifters).set({ syncedAt: startedAt, tokenFailedAt: null }).where(eq(lifters.id, lifterId));
  });
}

/**
 * Sincroniza o cache do lifter com a Hevy. Na primeira vez baixa tudo; depois, só os eventos.
 * shortcut: exercise templates só vêm no download completo; um exercício custom criado depois fica sem template até reconectar.
 */
export async function syncLifter(lifterId: string): Promise<void> {
  const [l] = await db.select({ syncedAt: lifters.syncedAt }).from(lifters).where(eq(lifters.id, lifterId));
  if (!l) return;
  const token = await getAccessToken(lifterId);
  try {
    if (l.syncedAt) await eventsSync(lifterId, token, l.syncedAt);
    else await fullSync(lifterId, token);
  } catch (err) {
    if (err instanceof TokenRejected) await markTokenFailed(lifterId);
    throw err;
  }
}

/**
 * Erase my data: apaga o cache e mantém a conexão. O cursor vai para agora, então o histórico
 * antigo não volta; só treinos registrados ou editados depois entram no cache.
 * Tabelas futuras com dados do lifter (ex.: fatos usados) também precisam ser apagadas aqui.
 */
export async function eraseLifterData(lifterId: string): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.delete(workouts).where(eq(workouts.lifterId, lifterId));
    await tx.delete(exerciseTemplates).where(eq(exerciseTemplates.lifterId, lifterId));
    await tx.delete(entries).where(eq(entries.lifterId, lifterId));
    // No recado after an erase: every browser is forgotten (the lifter can turn texts on again), and no failed
    // webhook page is retried. The delivery row stays as the dedupe, without the lifter.
    await tx.delete(pushSubscriptions).where(eq(pushSubscriptions.lifterId, lifterId));
    await tx.update(webhookDeliveries).set({ lifterId: null, failedAt: null }).where(eq(webhookDeliveries.lifterId, lifterId));
    // Soma a margem para o próximo since ser exatamente agora: nada de antes do erase volta.
    // The saved zone goes too; the diary stays "ready" so no first diary is rewritten from new workouts.
    await tx.update(lifters).set({ syncedAt: new Date(Date.now() + SINCE_OVERLAP_MS), timeZone: null }).where(eq(lifters.id, lifterId));
  });
}
