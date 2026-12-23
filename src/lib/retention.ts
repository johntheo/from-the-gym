import { lt, or } from "drizzle-orm";
import { db } from "@/db";
import { lifters, webhookDeliveries } from "@/db/schema";

const DAY = 86_400_000;
// Prazos prometidos em /privacy: mudar aqui exige mudar o texto lá.
export const WEBHOOK_ID_DAYS = 30;
export const INACTIVE_DAYS = 90;
export const TOKEN_FAILED_DAYS = 7;

/** Days until runRetention deletes a lifter whose token failed at `failedAt`. Between 1 (the cron runs daily) and 7 (a clock ahead can put `failedAt` in the future). */
export const daysLeft = (failedAt: Date | null, now = new Date()) =>
  failedAt ? Math.min(TOKEN_FAILED_DAYS, Math.max(1, Math.ceil((failedAt.getTime() + TOKEN_FAILED_DAYS * DAY - now.getTime()) / DAY))) : TOKEN_FAILED_DAYS;

const before = (now: Date, days: number) => new Date(now.getTime() - days * DAY);

/** Job diário de retenção. Apagar o lifter leva tudo dele junto (FK com cascade). */
export async function runRetention(now = new Date()) {
  const webhookIds = await db
    .delete(webhookDeliveries)
    .where(lt(webhookDeliveries.receivedAt, before(now, WEBHOOK_ID_DAYS)))
    .returning({ id: webhookDeliveries.workoutId });
  const gone = await db
    .delete(lifters)
    .where(
      or(
        lt(lifters.lastSeenAt, before(now, INACTIVE_DAYS)),
        // tokenFailedAt null nunca entra: em SQL, null < data não é verdadeiro.
        lt(lifters.tokenFailedAt, before(now, TOKEN_FAILED_DAYS)),
      ),
    )
    .returning({ id: lifters.id });
  return { webhookIds: webhookIds.length, lifters: gone.length };
}
