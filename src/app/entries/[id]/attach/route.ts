import { and, eq, isNull } from "drizzle-orm";
import type { NextRequest } from "next/server";
import { cardImage } from "@/cards/card";
import { db } from "@/db";
import { entries } from "@/db/schema";
import { attachOff } from "@/lib/attach";
import { getAccessToken, HEVY_TIMEOUT_MS } from "@/lib/hevy-oauth";
import { HEVY_API_URL } from "@/lib/hevy-sync";
import { SESSION_COOKIE, verifySession } from "@/lib/session";

// "Add to my Hevy workout" (docs/SPEC.md#anexar-à-hevy): GET is the preview, POST runs only after the lifter confirms.
// Only POST /v1/workouts/{id}/images: never PUT the workout, it can make it public. An image only comes off in the Hevy app.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_MEDIA = 3;

// The scope is chosen per app on Hevy and isn't in the token response, so a missing modify-workout shows up as a 403.
const ERRORS: Record<number, string> = {
  400: "Hevy turned it down. That workout may be full: 3 photos is Hevy's limit. I checked twice.",
  401: "Hevy didn't let us in. Reconnect Hevy and try again.",
  403: "Hevy didn't give From the Gym permission to add photos to your workouts. Reconnect Hevy and allow it.",
  404: "That workout isn't on Hevy anymore.",
  409: `That workout's full. ${MAX_MEDIA} photos, Hevy's limit. I checked.`,
  413: "The image is over Hevy's 10 MB limit. Download the square card and add it in the Hevy app.",
  415: "Hevy didn't accept the image format. Download the square card and add it in the Hevy app.",
};
const fail = (status: number) =>
  Response.json({ error: ERRORS[status] ?? "Hevy didn't answer. Try again in a minute." }, { status: ERRORS[status] ? status : 502 });

async function ownEntry(request: NextRequest, id: string) {
  const lifterId = verifySession(request.cookies.get(SESSION_COOKIE)?.value);
  if (!lifterId || !UUID.test(id)) return null;
  const [entry] = await db.select().from(entries).where(and(eq(entries.id, id), eq(entries.lifterId, lifterId))).limit(1);
  return entry ?? null;
}

// A refused refresh, a network error or a timeout is null: Hevy may or may not have the request. Any answer is a Response.
const hevy = async (lifterId: string, path: string, init: RequestInit = {}) => {
  try {
    const authorization = `Bearer ${await getAccessToken(lifterId)}`;
    return await fetch(new URL(path, HEVY_API_URL), { ...init, signal: AbortSignal.timeout(HEVY_TIMEOUT_MS), headers: { ...init.headers, authorization } });
  } catch (err) {
    console.error("attach: Hevy call failed", err);
    return null;
  }
};

type HevyWorkout = { id: string; title: string; start_time: string; media?: unknown[] };
type Entry = NonNullable<Awaited<ReturnType<typeof ownEntry>>>;

/** The page's workout on Hevy, or the status to fail with. */
async function workout(entry: Entry): Promise<HevyWorkout | number> {
  const res = await hevy(entry.lifterId, `/v1/workouts/${encodeURIComponent(entry.workoutId!)}`);
  return res?.ok ? res.json() : (res?.status ?? 502);
}

/**
 * After a timed-out upload (QA 36): more photos than before means it landed, so the page is added;
 * the same count frees it for a new upload. True when it landed.
 */
async function settle(entry: Entry, w: HevyWorkout) {
  const before = entry.attachPendingMedia!;
  const landed = (w.media?.length ?? 0) > before;
  await db
    .update(entries)
    .set(landed ? { attachPendingMedia: null } : { attachedAt: null, attachPendingMedia: null })
    .where(and(eq(entries.id, entry.id), eq(entries.attachPendingMedia, before)));
  return landed;
}

const off = (message: string) => Response.json({ error: message }, { status: 409 });
const release = (entry: Entry) => db.update(entries).set({ attachedAt: null }).where(eq(entries.id, entry.id));

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const entry = await ownEntry(request, (await params).id);
  if (!entry) return new Response("Not found", { status: 404 });
  const reason = attachOff(entry);
  if (reason) return off(reason);

  const w = await workout(entry);
  if (typeof w === "number") return fail(w);
  if (entry.attachPendingMedia !== null && (await settle(entry, w))) return off(attachOff({ ...entry, attachPendingMedia: null })!);
  if ((w.media?.length ?? 0) >= MAX_MEDIA) return fail(409);
  return Response.json({ workout: { id: w.id, title: w.title, startTime: w.start_time } });
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const entry = await ownEntry(request, (await params).id);
  if (!entry) return new Response("Not found", { status: 404 });
  const reason = attachOff(entry);
  if (reason) return off(reason);

  // The last upload timed out: check Hevy before sending the image again.
  let known: HevyWorkout | undefined;
  if (entry.attachPendingMedia !== null) {
    const w = await workout(entry);
    if (typeof w === "number") return fail(w);
    if (await settle(entry, w)) return Response.json({ ok: true }, { status: 201 });
    known = w;
  }

  // Claim the page before uploading, so two taps (or two tabs) can't add it twice. Released if Hevy says no.
  const [claimed] = await db
    .update(entries)
    .set({ attachedAt: new Date() })
    .where(and(eq(entries.id, entry.id), isNull(entries.attachedAt)))
    .returning({ id: entries.id });
  if (!claimed) return off(attachOff({ ...entry, attachedAt: new Date(), attachPendingMedia: null })!);

  // How many photos the workout has now, so a timed-out upload can be checked later.
  const w = known ?? (await workout(entry));
  const png = typeof w === "number" ? null : await cardImage(entry, "1x1").then((card) => card.arrayBuffer(), () => null);
  if (typeof w === "number" || !png) {
    await release(entry);
    return fail(typeof w === "number" ? w : 502);
  }
  const res = await hevy(entry.lifterId, `/v1/workouts/${encodeURIComponent(entry.workoutId!)}/images`, { method: "POST", headers: { "content-type": "image/png" }, body: png });
  if (res?.status === 201) return Response.json({ ok: true }, { status: 201 });
  // No answer: Hevy may have the image. Keep the claim and remember the count; the next try or preview checks it.
  if (!res) await db.update(entries).set({ attachPendingMedia: w.media?.length ?? 0 }).where(eq(entries.id, entry.id));
  else await release(entry);
  return fail(res?.status ?? 502);
}
