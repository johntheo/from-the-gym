import { and, desc, eq } from "drizzle-orm";
import * as webpush from "web-push";
import { CAST } from "@/cast/art";
import { castFacts, type Casting } from "@/cast/casting";
import { db } from "@/db";
import { entries, exerciseTemplates, pushSubscriptions, workouts } from "@/db/schema";
import { extractFacts } from "@/facts/facts";
import type { HevyExerciseTemplate, HevyWorkout } from "@/facts/hevy";
import { leastRecent } from "@/lib/diary";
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

export async function saveSubscription(lifterId: string, sub: Subscription, timeZone: string) {
  const row = { lifterId, p256dh: sub.keys.p256dh, auth: sub.keys.auth, timeZone };
  await db
    .insert(pushSubscriptions)
    .values({ endpoint: sub.endpoint, ...row })
    .onConflictDoUpdate({ target: pushSubscriptions.endpoint, set: row });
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

// Which facts fit each reason (in order of preference); the least recently used of them speaks. None fits: the whole cast.
const PREFER: Record<Trigger | "demo", Casting["type"][]> = {
  vanished: ["longestGap", "abandoned", "crutch"],
  habitual: ["weekdays", "crutch"],
  demo: [],
};

/**
 * Writes one recado from the lifter's own facts, saves it in the caixa de recados and pushes it to every browser
 * they subscribed. Null when the history has no fact yet.
 */
export async function sendRecado(
  lifterId: string,
  reason: Trigger | "demo",
  { timeZone, llm = openRouterLlm(), push = webPush }: { timeZone?: string; llm?: Llm | null; push?: Push } = {},
): Promise<Written | null> {
  const [ws, ts, past, subs] = await Promise.all([
    db.select({ data: workouts.data }).from(workouts).where(eq(workouts.lifterId, lifterId)),
    db.select({ data: exerciseTemplates.data }).from(exerciseTemplates).where(eq(exerciseTemplates.lifterId, lifterId)),
    db.select({ type: entries.type }).from(entries).where(and(eq(entries.lifterId, lifterId), eq(entries.kind, "note"))).orderBy(desc(entries.createdAt)),
    db.select().from(pushSubscriptions).where(eq(pushSubscriptions.lifterId, lifterId)),
  ]);
  const templates = ts.map((t) => t.data as HevyExerciseTemplate);
  const facts = extractFacts({ workouts: ws.map((w) => w.data as HevyWorkout), templates, now: new Date(), timeZone: timeZone ?? subs[0]?.timeZone });
  const castings = castFacts(facts, templates);
  if (!castings.length) return null;

  const preferred = PREFER[reason].flatMap((type) => castings.filter((c) => c.type === type));
  const casting = leastRecent(preferred.length ? preferred : castings, past.map((p) => p.type));

  const recado = await write(casting, facts, "note", llm);
  await saveWritings(lifterId, [recado]);
  // The tap opens the caixa de recados (id="notes" on page.tsx).
  const payload = { title: CAST.find((c) => c.id === casting.character)!.name, body: recado.text, url: "/#notes" };
  await Promise.all(
    subs.map(async (s) => {
      const status = await push({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload).catch((err) => {
        console.error("push falhou", err);
        return 0;
      });
      // 404/410: the browser dropped the subscription; forget it.
      if (status === 404 || status === 410) await db.delete(pushSubscriptions).where(eq(pushSubscriptions.endpoint, s.endpoint));
    }),
  );
  return recado;
}

/**
 * Daily job: every lifter who let the gym text them gets at most one recado, if a trigger fires and the limits allow.
 * The zone is the most recent browser's.
 * shortcut: one lifter at a time, each with its own LLM call; batch it if the cron gets close to the function timeout.
 */
export async function runRecados(now = new Date(), opts: { llm?: Llm | null; push?: Push } = {}) {
  const subs = await db.select({ lifterId: pushSubscriptions.lifterId, timeZone: pushSubscriptions.timeZone }).from(pushSubscriptions).orderBy(desc(pushSubscriptions.createdAt));
  const zones = new Map<string, string>();
  for (const s of subs) if (!zones.has(s.lifterId)) zones.set(s.lifterId, s.timeZone);

  let sent = 0;
  for (const [lifterId, timeZone] of zones) {
    const [ws, notes] = await Promise.all([
      db.select({ startTime: workouts.startTime }).from(workouts).where(eq(workouts.lifterId, lifterId)),
      db.select({ createdAt: entries.createdAt }).from(entries).where(and(eq(entries.lifterId, lifterId), eq(entries.kind, "note"))),
    ]);
    const why = trigger(ws.map((w) => w.startTime), now, timeZone);
    if (!why || !canSend(notes.map((n) => n.createdAt), now, timeZone)) continue;
    try {
      if (await sendRecado(lifterId, why, { timeZone, ...opts })) sent++;
    } catch (err) {
      console.error("recado falhou", lifterId, err);
    }
  }
  return { lifters: zones.size, sent };
}
