import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import * as webpush from "web-push";
import { CAST } from "@/cast/art";
import { castFacts, type Casting } from "@/cast/casting";
import { db } from "@/db";
import { entries, exerciseTemplates, lifters, pushSubscriptions, workouts } from "@/db/schema";
import { extractFacts } from "@/facts/facts";
import type { HevyExerciseTemplate, HevyWorkout } from "@/facts/hevy";
import { dayKey, MAX_PER_DAY } from "@/lib/days";
import { leastRecent, notesOn } from "@/lib/diary";
import { lifterZone } from "@/lib/entry";
import { openRouterLlm, saveWritings, write, type Llm, type Written } from "@/writer/writer";
import { canSend, trigger, type Trigger } from "./rules";

export type Subscription = { endpoint: string; keys: { p256dh: string; auth: string } };
export type Payload = { title: string; body: string; url: string };
/** Sends one push; resolves to the HTTP status from the push service. */
export type Push = (sub: Subscription, payload: Payload) => Promise<number>;

// Push services of Chrome, Firefox, Safari/iOS and Edge. The server POSTs to the endpoint, so anything else is refused (SSRF).
const PUSH_HOSTS = /^(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[\w-]+\.notify\.windows\.com)$/;

/** Null when the browser's subscription and zone are usable, else why not. */
export function checkSubscription(sub: unknown, timeZone: unknown): string | null {
  const s = sub as Partial<Subscription> | null;
  let url: URL;
  try {
    url = new URL(String(s?.endpoint));
  } catch {
    return "bad endpoint";
  }
  if (url.protocol !== "https:" || !PUSH_HOSTS.test(url.hostname)) return "unknown push service";
  if (typeof s?.keys?.p256dh !== "string" || typeof s.keys.auth !== "string") return "missing keys";
  try {
    new Intl.DateTimeFormat("en", { timeZone: String(timeZone) });
  } catch {
    return "bad time zone";
  }
  return null;
}

/** False when the endpoint is already another lifter's: it keeps its owner. */
export async function saveSubscription(lifterId: string, sub: Subscription, timeZone: string): Promise<boolean> {
  const row = { lifterId, p256dh: sub.keys.p256dh, auth: sub.keys.auth, timeZone, failures: 0 };
  const saved = await db
    .insert(pushSubscriptions)
    .values({ endpoint: sub.endpoint, ...row })
    .onConflictDoUpdate({ target: pushSubscriptions.endpoint, set: row, setWhere: eq(pushSubscriptions.lifterId, lifterId) })
    .returning({ endpoint: pushSubscriptions.endpoint });
  return saved.length > 0;
}

/** "Stop the texts": forgets this browser's subscription, only if it is the lifter's own. */
export async function removeSubscription(lifterId: string, endpoint: string) {
  await db.delete(pushSubscriptions).where(and(eq(pushSubscriptions.lifterId, lifterId), eq(pushSubscriptions.endpoint, endpoint)));
}

/** Real Web Push with the VAPID keys. Without them nothing is sent (the recado still lands in the caixa). */
export const webPush: Push = async (sub, payload) => {
  const { NEXT_PUBLIC_VAPID_PUBLIC_KEY: publicKey, VAPID_PRIVATE_KEY: privateKey, VAPID_SUBJECT: subject } = process.env;
  if (!publicKey || !privateKey || !subject) return 0;
  try {
    const res = await webpush.sendNotification(sub, JSON.stringify(payload), { vapidDetails: { subject, publicKey, privateKey }, TTL: 6 * 3600 });
    return res.statusCode;
  } catch (err) {
    if (err instanceof webpush.WebPushError) return err.statusCode;
    throw err;
  }
};

const MAX_PUSH_FAILURES = 3;

// Which facts fit each reason (in order of preference); the least recently used of them speaks. None fits: the whole cast.
const PREFER: Record<Trigger | "demo", Casting["type"][]> = {
  vanished: ["longestGap", "abandoned", "crutch"],
  habitual: ["weekdays", "crutch"],
  demo: [],
};

/**
 * Writes one recado from the lifter's own facts, saves it on today's page of the diary and pushes it to every browser
 * they subscribed. `pushed` counts the browsers the push service accepted. Null when the history has no fact yet or
 * today already has MAX_PER_DAY notes. `timeZone`: the lifter's (lifterZone when not given).
 */
export async function sendRecado(
  lifterId: string,
  reason: Trigger | "demo",
  { timeZone, llm = openRouterLlm(), push = webPush }: { timeZone?: string; llm?: Llm | null; push?: Push } = {},
): Promise<(Written & { id: string; pushed: number }) | null> {
  const zone = timeZone ?? (await lifterZone(lifterId));
  const day = dayKey(new Date(), zone);
  if ((await notesOn(lifterId, day)) >= MAX_PER_DAY) return null;
  const [ws, ts, past, subs] = await Promise.all([
    db.select({ data: workouts.data }).from(workouts).where(eq(workouts.lifterId, lifterId)),
    db.select({ data: exerciseTemplates.data }).from(exerciseTemplates).where(eq(exerciseTemplates.lifterId, lifterId)),
    db.select({ type: entries.type }).from(entries).where(and(eq(entries.lifterId, lifterId), eq(entries.kind, "note"))).orderBy(desc(entries.createdAt)),
    db.select().from(pushSubscriptions).where(eq(pushSubscriptions.lifterId, lifterId)),
  ]);
  const templates = ts.map((t) => t.data as HevyExerciseTemplate);
  const facts = extractFacts({ workouts: ws.map((w) => w.data as HevyWorkout), templates, now: new Date(), timeZone: zone });
  const castings = castFacts(facts, templates);
  if (!castings.length) return null;

  const preferred = PREFER[reason].flatMap((type) => castings.filter((c) => c.type === type));
  const casting = leastRecent(preferred.length ? preferred : castings, past.map((p) => p.type));

  const recado = await write(casting, facts, "note", llm);
  const [id] = await saveWritings(lifterId, [recado], { demo: reason === "demo", day });
  if (!id) return null; // the day filled up while it was being written
  // The tap opens the diary on this note: it scrolls there and counts as read.
  const payload = { title: CAST.find((c) => c.id === casting.character)!.name, body: recado.text, url: `/#${id}` };
  const statuses = await Promise.all(
    subs.map(async (s) => {
      const status = await push({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload).catch((err) => {
        console.error("push falhou", err);
        return -1;
      });
      const where = eq(pushSubscriptions.endpoint, s.endpoint);
      if (status >= 200 && status < 300) {
        if (s.failures) await db.update(pushSubscriptions).set({ failures: 0 }).where(where);
      } else if (status === 0) {
        // No VAPID keys here: not the subscription's fault.
      } else if (status === 404 || status === 410 || s.failures + 1 >= MAX_PUSH_FAILURES) {
        // 404/410: the browser dropped the subscription. Other refusals (bad keys, VAPID changed) get a few tries first.
        await db.delete(pushSubscriptions).where(where);
      } else {
        await db.update(pushSubscriptions).set({ failures: sql`${pushSubscriptions.failures} + 1` }).where(where);
      }
      return status;
    }),
  );
  return { ...recado, id, pushed: statuses.filter((st) => st >= 200 && st < 300).length };
}

/**
 * Runs 3 times a day (vercel.json) so every zone has a run outside its quiet hours; canSend keeps it to 1 a day.
 * Every lifter who let the gym text them gets at most one recado, if a trigger fires and the limits allow.
 * `lifterIds` limits the run to those lifters (tests).
 * The zone is the most recent browser's. A lifter whose Hevy token was refused gets nothing until they reconnect.
 * shortcut: one lifter at a time, each with its own LLM call; batch it if the cron gets close to the function timeout.
 */
export async function runRecados(now = new Date(), { lifterIds, ...opts }: { llm?: Llm | null; push?: Push; lifterIds?: string[] } = {}) {
  const subs = await db
    .select({ lifterId: pushSubscriptions.lifterId, timeZone: pushSubscriptions.timeZone })
    .from(pushSubscriptions)
    .innerJoin(lifters, eq(lifters.id, pushSubscriptions.lifterId))
    .where(and(isNull(lifters.tokenFailedAt), lifterIds && inArray(pushSubscriptions.lifterId, lifterIds)))
    .orderBy(desc(pushSubscriptions.createdAt));
  const zones = new Map<string, string>();
  for (const s of subs) if (!zones.has(s.lifterId)) zones.set(s.lifterId, s.timeZone);

  let sent = 0;
  for (const [lifterId, timeZone] of zones) {
    // One lifter's failure (a bad zone in the row: RangeError) skips only that lifter.
    try {
      const [ws, notes] = await Promise.all([
        db.select({ startTime: workouts.startTime }).from(workouts).where(eq(workouts.lifterId, lifterId)),
        // "Get a note now" was asked for: it doesn't use up the day's recado.
        db.select({ createdAt: entries.createdAt }).from(entries).where(and(eq(entries.lifterId, lifterId), eq(entries.kind, "note"), eq(entries.demo, false))),
      ]);
      const why = trigger(ws.map((w) => w.startTime), now, timeZone);
      if (!why || !canSend(notes.map((n) => n.createdAt), now, timeZone)) continue;
      if (await sendRecado(lifterId, why, { timeZone, ...opts })) sent++;
    } catch (err) {
      console.error("recado falhou", lifterId, err);
    }
  }
  return { lifters: zones.size, sent };
}
