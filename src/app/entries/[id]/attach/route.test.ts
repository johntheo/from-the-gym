import { randomBytes } from "node:crypto";
import { like } from "drizzle-orm";
import { NextRequest } from "next/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db";
import { entries, lifters, workouts } from "@/db/schema";
import { encrypt } from "@/lib/crypto";
import { HEVY_API_URL } from "@/lib/hevy-sync";
import { SESSION_COOKIE, signSession } from "@/lib/session";
import { GET, POST } from "./route";

// Nunca falamos com a Hevy de verdade aqui: anexar é irreversível (só sai pelo app da Hevy).
let owner = "";
let other = "";
let entryId = "";
let calls: { url: URL; method: string; type: string | null; bytes: number }[] = [];
let media = 0;
let getStatus = 200;
let postStatus = 201;

const hevyWorkout = (id: string) => ({ id, title: "Push day", start_time: "2026-12-20T09:00:00Z", media: Array.from({ length: media }, (_, i) => ({ type: "image", url: `https://x/${i}.jpg` })) });

const realFetch = globalThis.fetch;
const fetchMock = vi.fn(async (input: URL | string, init: RequestInit = {}) => {
  const url = new URL(input);
  if (url.protocol === "data:") return realFetch(input, init); // Satori loads its wasm this way
  const method = init.method ?? "GET";
  const body = init.body as ArrayBuffer | Uint8Array | undefined;
  calls.push({ url, method, type: new Headers(init.headers).get("content-type"), bytes: body?.byteLength ?? 0 });
  expect(url.origin).toBe(HEVY_API_URL);
  expect(new Headers(init.headers).get("authorization")).toBe("Bearer access-ok");
  const m = url.pathname.match(/^\/v1\/workouts\/([^/]+)(\/images)?$/);
  if (!m) return new Response("{}", { status: 404 });
  if (method === "GET" && !m[2]) return getStatus === 200 ? Response.json(hevyWorkout(m[1])) : new Response("{}", { status: getStatus });
  if (method === "POST" && m[2]) return postStatus === 201 ? Response.json(hevyWorkout(m[1]), { status: 201 }) : Response.json({ error: "nope" }, { status: postStatus });
  return new Response("{}", { status: 405 });
});

const newLifter = async () =>
  (
    await db
      .insert(lifters)
      .values({
        hevyUserId: `attachtest-${randomBytes(4).toString("hex")}`,
        username: "jane_lifts",
        accessToken: encrypt("access-ok"),
        refreshToken: encrypt("refresh-ok"),
        accessTokenExpiresAt: new Date(Date.now() + 3600_000),
      })
      .returning()
  )[0].id;

const cacheWorkout = (lifterId: string, id: string, start: string) =>
  db.insert(workouts).values({ lifterId, id, startTime: new Date(start), data: { id, title: `Workout ${id}`, start_time: start } });

beforeAll(async () => {
  vi.stubEnv("TOKEN_ENCRYPTION_KEY", randomBytes(32).toString("base64"));
  vi.stubEnv("SESSION_SECRET", "session-secret-de-teste");
  owner = await newLifter();
  other = await newLifter();
  await cacheWorkout(owner, "old", "2026-12-01T09:00:00Z");
  await cacheWorkout(owner, "latest", "2026-12-20T09:00:00Z");
  await cacheWorkout(other, "theirs", "2026-12-22T09:00:00Z");
  [{ id: entryId }] = await db
    .insert(entries)
    .values({ lifterId: owner, kind: "entry", fact: "longestGap", type: "longestGap", character: "the-locker", role: "noir", text: "66 days. You walked out. They never do.", source: "fallback" })
    .returning();
});

beforeEach(() => {
  calls = [];
  media = 0;
  getStatus = 200;
  postStatus = 201;
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  // Regra do ticket: nunca PUT no treino (pode torná-lo público).
  expect(calls.filter((c) => c.method === "PUT")).toEqual([]);
  vi.unstubAllGlobals();
});

afterAll(async () => {
  vi.unstubAllEnvs();
  await db.delete(lifters).where(like(lifters.hevyUserId, "attachtest-%"));
  await db.$client.end();
});

const req = (method: string, lifterId?: string, body?: object) => {
  const r = new NextRequest(`http://localhost:3104/entries/${entryId}/attach`, { method, body: body && JSON.stringify(body) });
  if (lifterId) r.cookies.set(SESSION_COOKIE, signSession(lifterId));
  return r;
};
const ctx = (id = entryId) => ({ params: Promise.resolve({ id }) });

describe("GET /entries/:id/attach (preview)", () => {
  it("reads the lifter's latest workout from Hevy and returns it for the preview", async () => {
    const res = await GET(req("GET", owner), ctx());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ workout: { id: "latest", title: "Push day", startTime: "2026-12-20T09:00:00Z" } });
    expect(calls.map((c) => `${c.method} ${c.url.pathname}`)).toEqual(["GET /v1/workouts/latest"]);
  });

  it("turns the button off when the workout already has 3 photos or videos", async () => {
    media = 3;
    const res = await GET(req("GET", owner), ctx());
    expect(res.status).toBe(409);
    expect((await res.json()).error).toMatch(/3/);
  });

  it("asks to reconnect when the token lacks modify-workout", async () => {
    getStatus = 403;
    const res = await GET(req("GET", owner), ctx());
    expect(res.status).toBe(403);
    expect((await res.json()).error).toMatch(/reconnect/i);
  });

  it("says so when there is no workout to attach to", async () => {
    getStatus = 404;
    expect((await GET(req("GET", owner), ctx())).status).toBe(404);
    const empty = await newLifter();
    expect((await GET(req("GET", empty), ctx())).status).toBe(404);
  });

  it("answers with a message when the token can't be refreshed or Hevy is down", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => {
      throw new TypeError("fetch failed");
    }));
    const res = await GET(req("GET", owner), ctx());
    expect(res.status).toBe(502);
    expect((await res.json()).error).toMatch(/try again/i);
  });

  it("is a 404 without a session or for another lifter's entry, and calls nobody", async () => {
    expect((await GET(req("GET"), ctx())).status).toBe(404);
    expect((await GET(req("GET", other), ctx())).status).toBe(404);
    expect((await GET(req("GET", owner), ctx("not-a-uuid"))).status).toBe(404);
    expect(calls).toEqual([]);
  });
});

describe("POST /entries/:id/attach (the lifter confirmed)", () => {
  it("uploads the 1:1 card's PNG bytes to /v1/workouts/{id}/images", async () => {
    const res = await POST(req("POST", owner, { workoutId: "latest" }), ctx());
    expect(res.status).toBe(201);
    expect(calls).toHaveLength(1);
    const [c] = calls;
    expect(`${c.method} ${c.url.pathname}`).toBe("POST /v1/workouts/latest/images");
    expect(c.type).toBe("image/png");
    expect(c.bytes).toBeGreaterThan(1000);
  }, 30_000);

  it.each([
    [400, /3 photos|valid image/i],
    [413, /10 MB/],
    [415, /format/i],
    [403, /reconnect/i],
  ])("turns Hevy's %i into a message for the lifter", async (status, message) => {
    postStatus = status;
    const res = await POST(req("POST", owner, { workoutId: "latest" }), ctx());
    expect(res.status).toBe(status);
    expect((await res.json()).error).toMatch(message);
  }, 30_000);

  it("only attaches to a workout in the lifter's own cache", async () => {
    expect((await POST(req("POST", owner, { workoutId: "theirs" }), ctx())).status).toBe(404);
    expect((await POST(req("POST", owner, {}), ctx())).status).toBe(404);
    expect((await POST(req("POST", other, { workoutId: "theirs" }), ctx())).status).toBe(404);
    expect(calls).toEqual([]);
  });
});
