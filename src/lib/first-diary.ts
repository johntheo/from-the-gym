import { and, desc, eq, isNull, lt, or } from "drizzle-orm";
import type { CharacterId } from "@/cast/art";
import { castFacts, type Casting } from "@/cast/casting";
import { db } from "@/db";
import { entries, exerciseTemplates, lifters, workouts } from "@/db/schema";
import { extractFacts, type Facts } from "@/facts/facts";
import type { HevyExerciseTemplate, HevyWorkout } from "@/facts/hevy";
import { openRouterLlm, saveWritings, write, type Llm } from "@/writer/writer";
import { firstDays, type PlannedDay } from "./days";
import { claimDelivery, deliver, forgetPastDeliveries } from "./deliveries";
import { leastRecent, notesOn } from "./diary";

// The first diary: right after connecting, today and the last days with a workout are written in the background (after()),
// one by one, while the home shows a dashed placeholder per day and refreshes. Each day is written once (a day with a note,
// or a workout with a page, is skipped), so a second run only finishes what the first didn't.

/** A claimed run that didn't finish in this long died with its function: the next home visit runs it again. The home gives up waiting then too. */
export const FIRST_DIARY_MS = 3 * 60_000;

/** True if this visit gets to write the first diary: not written yet, and nobody started it in the last FIRST_DIARY_MS. */
export async function claimFirstDiary(lifterId: string, now = new Date()): Promise<boolean> {
  const rows = await db
    .update(lifters)
    .set({ diaryStartedAt: now })
    .where(
      and(
        eq(lifters.id, lifterId),
        isNull(lifters.diaryReadyAt),
        or(isNull(lifters.diaryStartedAt), lt(lifters.diaryStartedAt, new Date(now.getTime() - FIRST_DIARY_MS))),
      ),
    )
    .returning({ id: lifters.id });
  return rows.length > 0;
}

type Plan = { days: (PlannedDay & { character: CharacterId; written: boolean })[]; facts: Facts; castings: Casting[]; past: string[] };

/**
 * Which days the first diary writes (src/lib/days.ts firstDays), whether each is written yet, and who writes it: the
 * voices are picked the same way the pages pick them (least recent type first), so the placeholder names the writer.
 * Today without a workout gets a recado from The Locker.
 */
export async function firstDiaryPlan(lifterId: string, timeZone: string, now = new Date()): Promise<Plan> {
  const [ws, ts, done] = await Promise.all([
    db.select({ id: workouts.id, startTime: workouts.startTime, data: workouts.data }).from(workouts).where(eq(workouts.lifterId, lifterId)),
    db.select({ data: exerciseTemplates.data }).from(exerciseTemplates).where(eq(exerciseTemplates.lifterId, lifterId)),
    db.select({ day: entries.day, type: entries.type }).from(entries).where(eq(entries.lifterId, lifterId)).orderBy(desc(entries.createdAt)),
  ]);
  const templates = ts.map((t) => t.data as HevyExerciseTemplate);
  const facts = extractFacts({ workouts: ws.map((w) => w.data as HevyWorkout), templates, now });
  const castings = castFacts(facts, templates);
  const past = done.map((d) => d.type);
  const writtenDays = new Set(done.map((d) => d.day));
  let next = past;
  const days = firstDays(ws, now, timeZone).map((d) => {
    const written = writtenDays.has(d.day);
    let character: CharacterId = "the-locker";
    if (!written && castings.length) {
      const c = leastRecent(castings, next);
      next = [c.type, ...next];
      if (d.workoutId) character = c.character;
    }
    return { ...d, character, written };
  });
  return { days, facts, castings, past };
}

/**
 * Writes the first diary, today first, then newest to oldest, each note saved as soon as it's ready (unread).
 * A workout day goes through the webhook's queue (claimDelivery/deliver): a failure is kept there and the daily cron
 * tries it again. One day failing never stops the others. At the end the diary is ready.
 */
export async function writeFirstDiary(lifterId: string, timeZone: string, llm: Llm | null = openRouterLlm()) {
  const { days, facts, castings } = await firstDiaryPlan(lifterId, timeZone);
  await forgetPastDeliveries(lifterId, days.flatMap((d) => (d.written || !d.workoutId ? [] : [d.workoutId])));
  for (const d of days) {
    if (d.written) continue;
    try {
      if (d.workoutId) {
        if (await claimDelivery(lifterId, d.workoutId)) await deliver(lifterId, d.workoutId, { sync: false, llm, timeZone });
      } else if (castings.length && !(await notesOn(lifterId, d.day))) {
        const past = (await db.select({ type: entries.type }).from(entries).where(eq(entries.lifterId, lifterId)).orderBy(desc(entries.createdAt))).map((p) => p.type);
        const casting = { ...leastRecent(castings, past), character: "the-locker" as const };
        // max 1: a Try again while the first run is still writing must not leave a second recado on the day (QA 54).
        await saveWritings(lifterId, [await write(casting, facts, "note", llm)], { day: d.day, max: 1 });
      }
    } catch (err) {
      console.error("primeiro diário: um dia falhou", err);
    }
  }
  await db.update(lifters).set({ diaryReadyAt: new Date() }).where(eq(lifters.id, lifterId));
}
