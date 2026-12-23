import { and, desc, eq, gt, inArray, isNotNull, isNull, lt, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { webhookDeliveries } from "@/db/schema";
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

/** When the lifter's newest page still being written (claimed, not done nor failed) started, or null. */
export async function writingSince(lifterId: string, now = new Date()): Promise<Date | null> {
  const [row] = await db
    .select({ at: webhookDeliveries.claimedAt })
    .from(webhookDeliveries)
    .where(and(eq(webhookDeliveries.lifterId, lifterId), isNull(webhookDeliveries.failedAt), gt(webhookDeliveries.claimedAt, new Date(now.getTime() - WRITING_MS))))
    .orderBy(desc(webhookDeliveries.claimedAt))
    .limit(1);
  return row?.at ?? null;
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
