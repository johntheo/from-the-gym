import { and, desc, eq } from "drizzle-orm";
import type { NextRequest } from "next/server";
import { cardImage } from "@/cards/card";
import { db } from "@/db";
import { entries, workouts } from "@/db/schema";
import { getAccessToken } from "@/lib/hevy-oauth";
import { HEVY_API_URL } from "@/lib/hevy-sync";
import { SESSION_COOKIE, verifySession } from "@/lib/session";

// "Add to my Hevy workout" (docs/SPEC.md#anexar-à-hevy): GET is the preview, POST runs only after the lifter confirms.
// Only POST /v1/workouts/{id}/images: never PUT the workout, it can make it public. An image only comes off in the Hevy app.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_MEDIA = 3;

// The scope is chosen per app on Hevy and isn't in the token response, so a missing modify-workout shows up as a 403.
const ERRORS: Record<number, string> = {
  400: "Hevy didn't take it: that workout may already have 3 photos or videos.",
  401: "Hevy didn't let us in. Reconnect Hevy and try again.",
  403: "From the Gym can't add photos to your workouts yet. Reconnect Hevy and allow it.",
  404: "That workout isn't on Hevy anymore.",
  409: `That workout already has ${MAX_MEDIA} photos or videos, the most Hevy allows.`,
  413: "The image is over Hevy's 10 MB limit.",
  415: "Hevy didn't accept the image format.",
};
const fail = (status: number) =>
  Response.json({ error: ERRORS[status] ?? "Hevy didn't answer. Try again in a minute." }, { status: ERRORS[status] ? status : 502 });

async function ownEntry(request: NextRequest, id: string) {
  const lifterId = verifySession(request.cookies.get(SESSION_COOKIE)?.value);
  if (!lifterId || !UUID.test(id)) return null;
  const [entry] = await db.select().from(entries).where(and(eq(entries.id, id), eq(entries.lifterId, lifterId))).limit(1);
  return entry ?? null;
}

// A refused refresh or a network error becomes a 502 with a message, like any other Hevy failure.
const hevy = async (lifterId: string, path: string, init: RequestInit = {}) => {
  try {
    return await fetch(new URL(path, HEVY_API_URL), { ...init, headers: { ...init.headers, authorization: `Bearer ${await getAccessToken(lifterId)}` } });
  } catch (err) {
    console.error("attach: Hevy call failed", err);
    return new Response(null, { status: 502 });
  }
};

// shortcut: attaches to the lifter's latest cached workout, since entries don't keep their workoutId; store it if pages pile up.
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const entry = await ownEntry(request, (await params).id);
  if (!entry) return new Response("Not found", { status: 404 });

  const [latest] = await db.select({ id: workouts.id }).from(workouts).where(eq(workouts.lifterId, entry.lifterId)).orderBy(desc(workouts.startTime)).limit(1);
  if (!latest) return Response.json({ error: "Log a workout on Hevy first: the page goes on your latest one." }, { status: 404 });

  const res = await hevy(entry.lifterId, `/v1/workouts/${encodeURIComponent(latest.id)}`);
  if (!res.ok) return fail(res.status);
  const w: { id: string; title: string; start_time: string; media?: unknown[] } = await res.json();
  if ((w.media?.length ?? 0) >= MAX_MEDIA) return fail(409);
  return Response.json({ workout: { id: w.id, title: w.title, startTime: w.start_time } });
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const entry = await ownEntry(request, (await params).id);
  if (!entry) return new Response("Not found", { status: 404 });

  const { workoutId } = await request.json().catch(() => ({}));
  if (typeof workoutId !== "string") return new Response("Not found", { status: 404 });
  const [workout] = await db.select({ id: workouts.id }).from(workouts).where(and(eq(workouts.lifterId, entry.lifterId), eq(workouts.id, workoutId))).limit(1);
  if (!workout) return new Response("Not found", { status: 404 });

  const png = await (await cardImage(entry, "1x1")).arrayBuffer();
  const res = await hevy(entry.lifterId, `/v1/workouts/${encodeURIComponent(workout.id)}/images`, {
    method: "POST",
    headers: { "content-type": "image/png" },
    body: png,
  });
  if (res.status !== 201) return fail(res.status);
  return Response.json({ ok: true }, { status: 201 });
}
