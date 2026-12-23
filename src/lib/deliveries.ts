import { and, eq, gt, inArray, isNotNull, isNull, lt, notExists, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { entries, webhookDeliveries, workouts } from "@/db/schema";
import { writeDiaryPage } from "./diary";

// Every try counts: the first, Hevy's 3 resends (1, 5 and 15 min) and then the daily cron, so 2 days of cron.
export const MAX_ATTEMPTS = 6;

// Longer than any function can run (Vercel's limit is 300 s): a try claimed before this died without saying so.
const STUCK_MS = 15 * 60_000;

/** Failed, or claimed and never finished (lifterId stays until success), with tries left. */
const retryable = () =>
  and(
    lt(webhookDeliveries.attempts, MAX_ATTEMPTS),
    or(
      isNotNull(webhookDeliveries.failedAt),
      and(isNotNull(webhookDeliveries.lifterId), lt(webhookDeliveries.claimedAt, new Date(Date.now() - STUCK_MS))),
    ),
  );

// How long the home keeps checking for a page the webhook is still writing (the writer answers well within it).
export const WRITING_MS = 5 * 60_000;

const OPEN_DAYS_MS = 7 * 86_400_000;

export type OpenDelivery = { workoutId: string; startTime: Date; claimedAt: Date; writing: boolean };

/**
 * The lifter's pages from the last week that aren't on the diary yet (the row keeps the lifter until success): being
 * written now, or failed (or died) and waiting for a retry. The home shows each as a placeholder on its day.
 */
export async function openDeliveries(lifterId: string, now = new Date()): Promise<OpenDelivery[]> {
  const rows = await db
    .select({ workoutId: webhookDeliveries.workoutId, failedAt: webhookDeliveries.failedAt, claimedAt: webhookDeliveries.claimedAt, startTime: workouts.startTime })
    .from(webhookDeliveries)
    .innerJoin(workouts, and(eq(workouts.lifterId, lifterId), eq(workouts.id, webhookDeliveries.workoutId)))
    .where(and(eq(webhookDeliveries.lifterId, lifterId), gt(webhookDeliveries.receivedAt, new Date(now.getTime() - OPEN_DAYS_MS))));
  return rows.map(({ failedAt, ...r }) => ({ ...r, writing: !failedAt && r.claimedAt.getTime() > now.getTime() - WRITING_MS }));
}

/** Try again on a failed (or dead) page, by the lifter: claims it even out of the cron's tries. True if this call took it. */
export async function retryDelivery(lifterId: string, workoutId: string, now = new Date()): Promise<boolean> {
  const rows = await db
    .update(webhookDeliveries)
    .set({ failedAt: null, claimedAt: now, attempts: sql`${webhookDeliveries.attempts} + 1` })
    .where(
      and(
        eq(webhookDeliveries.workoutId, workoutId),
        eq(webhookDeliveries.lifterId, lifterId),
        or(isNotNull(webhookDeliveries.failedAt), lt(webhookDeliveries.claimedAt, new Date(now.getTime() - WRITING_MS))),
      ),
    )
    .returning({ workoutId: webhookDeliveries.workoutId });
  return rows.length > 0;
}

/**
 * Takes the workout's page for this try. True for a new workout, or a failed one with tries left (it's then marked as
 * running). False when the page is done, running elsewhere (simultaneous deliveries) or out of tries.
 */
export async function claimDelivery(lifterId: string, workoutId: string): Promise<boolean> {
  const [row] = await db
    .insert(webhookDeliveries)
    .values({ workoutId, lifterId })
    .onConflictDoUpdate({
      target: webhookDeliveries.workoutId,
      set: { failedAt: null, claimedAt: new Date(), attempts: sql`${webhookDeliveries.attempts} + 1` },
      setWhere: retryable(),
    })
    .returning({ workoutId: webhookDeliveries.workoutId });
  return !!row;
}

/**
 * Done deliveries of these workouts that left no page for this lifter: a past connection's (the row outlives a
 * Disconnect or retention for 30 days, without its lifter). The first diary of a reconnect writes them again (QA 52).
 * Running or failed ones keep their lifter and stay; a page that does exist keeps its row, and saveWritings never
 * saves a second page for a workout, so a late resend from Hevy can't double it either.
 */
export async function forgetPastDeliveries(lifterId: string, workoutIds: string[]): Promise<void> {
  if (!workoutIds.length) return;
  await db
    .delete(webhookDeliveries)
    .where(
      and(
        inArray(webhookDeliveries.workoutId, workoutIds),
        isNull(webhookDeliveries.lifterId),
        notExists(db.select({ id: entries.id }).from(entries).where(and(eq(entries.lifterId, lifterId), eq(entries.workoutId, webhookDeliveries.workoutId)))),
      ),
    );
}

/** Writes the claimed page. A failure is kept (failedAt) for the next try; success forgets the lifter. */
export async function deliver(lifterId: string, workoutId: string, opts?: Parameters<typeof writeDiaryPage>[2]): Promise<boolean> {
  const where = eq(webhookDeliveries.workoutId, workoutId);
  try {
    await writeDiaryPage(lifterId, workoutId, opts);
    await db.update(webhookDeliveries).set({ lifterId: null }).where(where);
    return true;
  } catch (err) {
    console.error("webhook: página falhou", err);
    const [row] = await db.update(webhookDeliveries).set({ failedAt: new Date() }).where(where).returning({ attempts: webhookDeliveries.attempts });
    // The page is lost: say so where Vercel's runtime errors show it. The delivery id only, nothing about the lifter.
    if (row && row.attempts >= MAX_ATTEMPTS) console.error(`webhook: entrega ${workoutId} esgotou as ${MAX_ATTEMPTS} tentativas; a página não sai`);
    return false;
  }
}

/**
 * Daily cron: tries again every failed or stuck page with tries left (Hevy stops resending after 3, and a failure
 * after the webhook answered 200 is never resent). `lifterIds` limits it to those lifters (tests).
 */
// shortcut: one page at a time, each with its own LLM call; batch it if the cron gets close to the function timeout.
export async function retryDeliveries({ lifterIds }: { lifterIds?: string[] } = {}) {
  const failed = await db
    .select({ workoutId: webhookDeliveries.workoutId, lifterId: webhookDeliveries.lifterId })
    .from(webhookDeliveries)
    .where(and(retryable(), lifterIds && inArray(webhookDeliveries.lifterId, lifterIds)));
  let delivered = 0;
  for (const { workoutId, lifterId } of failed) {
    if (lifterId && (await claimDelivery(lifterId, workoutId)) && (await deliver(lifterId, workoutId))) delivered++;
  }
  return { retried: failed.length, delivered };
}
