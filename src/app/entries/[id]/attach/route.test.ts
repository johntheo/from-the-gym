import { randomBytes } from "node:crypto";
import { eq, like } from "drizzle-orm";
import { NextRequest } from "next/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db";
import { entries, lifters, workouts } from "@/db/schema";
import { encrypt } from "@/lib/crypto";
import { HEVY_TIMEOUT_MS } from "@/lib/hevy-oauth";
import { HEVY_API_URL } from "@/lib/hevy-sync";
import { SESSION_COOKIE, signSession } from "@/lib/session";
import { TZ_COOKIE } from "@/lib/zone";
import { GET as download } from "../card/[format]/route";
import { GET, POST } from "./route";

// Nunca falamos com a Hevy de verdade aqui: anexar é irreversível (só sai pelo app da Hevy).
let owner = "";
let other = "";
let calls: { url: URL; method: string; type: string | null; bytes: number }[] = [];
let uploaded: Buffer | null = null;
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
  if (body) uploaded = Buffer.from(body as ArrayBuffer);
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

/** A diary page. `workoutId` null = a Logbook page (or one written before the column existed). */
const newEntry = async (lifterId: string, workoutId: string | null = "from-webhook", attachedAt: Date | null = null) =>
  (
    await db
      .insert(entries)
      .values({ lifterId, kind: "entry", fact: "longestGap", type: "longestGap", character: "the-locker", role: "noir", text: "66 days. You walked out. They never do.", source: "fallback", workoutId, attachedAt })
      .returning()
  )[0].id;

const attachedAt = async (id: string) => (await db.select({ a: entries.attachedAt }).from(entries).where(eq(entries.id, id)))[0].a;
const pending = async (id: string) => (await db.select({ p: entries.attachPendingMedia }).from(entries).where(eq(entries.id, id)))[0].p;

beforeAll(async () => {
  vi.stubEnv("TOKEN_ENCRYPTION_KEY", randomBytes(32).toString("base64"));
  vi.stubEnv("SESSION_SECRET", "session-secret-de-teste");
  owner = await newLifter();
  other = await newLifter();
  // A newer workout in the cache: the page must still go on the workout it came from.
  await db.insert(workouts).values({ lifterId: owner, id: "newer", startTime: new Date("2026-12-22T09:00:00Z"), data: { id: "newer" } });
});

beforeEach(() => {
  calls = [];
  uploaded = null;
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

const req = (method: string, id: string, lifterId?: string) => {
  const r = new NextRequest(`http://localhost:3104/entries/${id}/attach`, { method });
  if (lifterId) r.cookies.set(SESSION_COOKIE, signSession(lifterId));
  return r;
};
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
const get = (id: string, lifterId = owner) => GET(req("GET", id, lifterId), ctx(id));
const post = (id: string, lifterId = owner) => POST(req("POST", id, lifterId), ctx(id));

describe("GET /entries/:id/attach (preview)", () => {
  it("reads the page's own workout from Hevy, not the latest one", async () => {
    const id = await newEntry(owner);
    const res = await get(id);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ workout: { id: "from-webhook", title: "Push day", startTime: "2026-12-20T09:00:00Z" } });
    expect(calls.map((c) => `${c.method} ${c.url.pathname}`)).toEqual(["GET /v1/workouts/from-webhook"]);
  });

  it("turns the button off when the workout already has 3 photos or videos", async () => {
    media = 3;
    const res = await get(await newEntry(owner));
    expect(res.status).toBe(409);
    expect((await res.json()).error).toMatch(/full.*3 photos/);
  });

  it("is off, without calling Hevy, for a page with no workout or one already added", async () => {
    const logbook = await get(await newEntry(owner, null));
    expect(logbook.status).toBe(409);
    expect((await logbook.json()).error).toMatch(/isn't from one workout/i);
    const added = await get(await newEntry(owner, "from-webhook", new Date()));
    expect(added.status).toBe(409);
    expect((await added.json()).error).toMatch(/already/i);
    expect(calls).toEqual([]);
  });

  it("asks to reconnect when the token lacks modify-workout", async () => {
    getStatus = 403;
    const res = await get(await newEntry(owner));
    expect(res.status).toBe(403);
    expect((await res.json()).error).toMatch(/permission to add photos.*reconnect/i);
  });

  it("says so when the workout is gone from Hevy", async () => {
    getStatus = 404;
    expect((await get(await newEntry(owner))).status).toBe(404);
  });

  it("answers with a message when the token can't be refreshed or Hevy is down", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => {
      throw new TypeError("fetch failed");
    }));
    const res = await get(await newEntry(owner));
    expect(res.status).toBe(502);
    expect((await res.json()).error).toMatch(/try again/i);
  });

  it("is a 404 without a session or for another lifter's entry, and calls nobody", async () => {
    const id = await newEntry(owner);
    expect((await GET(req("GET", id), ctx(id))).status).toBe(404);
    expect((await get(id, other)).status).toBe(404);
    expect((await get("not-a-uuid")).status).toBe(404);
    expect(calls).toEqual([]);
  });
});

describe("POST /entries/:id/attach (the lifter confirmed)", () => {
  it("uploads the 1:1 card's PNG bytes to the page's workout and remembers it", async () => {
    const id = await newEntry(owner);
    const res = await post(id);
    expect(res.status).toBe(201);
    // First how many photos the workout has (in case the upload times out), then the upload.
    expect(calls.map((c) => `${c.method} ${c.url.pathname}`)).toEqual(["GET /v1/workouts/from-webhook", "POST /v1/workouts/from-webhook/images"]);
    const c = calls[1];
    expect(c.type).toBe("image/png");
    expect(c.bytes).toBeGreaterThan(1000);
    expect(await attachedAt(id)).toBeInstanceOf(Date);

    // After a reload the page is still added: no second upload.
    calls = [];
    expect((await post(id)).status).toBe(409);
    expect((await get(id)).status).toBe(409);
    expect(calls).toEqual([]);
  }, 30_000);

  it("uploads the same card the download gives: the workout's title and start, in the lifter's zone", async () => {
    await db.insert(workouts).values({ lifterId: owner, id: "push-day", startTime: new Date("2026-12-20T20:21:00Z"), data: { id: "push-day", title: "Push Day" } });
    const id = await newEntry(owner, "push-day");
    const inLA = (method: string) => {
      const r = req(method, id, owner);
      r.cookies.set(TZ_COOKIE, "America/Los_Angeles");
      return r;
    };
    const card = await download(inLA("GET"), { params: Promise.resolve({ id, format: "1x1" }) });
    expect(card.status).toBe(200);
    expect((await POST(inLA("POST"), ctx(id))).status).toBe(201);
    // The meta line is only pixels here: the same bytes mean the same title, time and zone.
    expect(uploaded?.equals(Buffer.from(await card.arrayBuffer()))).toBe(true);
  }, 30_000);

  it("uploads once when the lifter taps twice at the same time", async () => {
    const id = await newEntry(owner);
    const statuses = (await Promise.all([post(id), post(id)])).map((r) => r.status).sort();
    expect(statuses).toEqual([201, 409]);
    expect(calls.filter((c) => c.method === "POST")).toHaveLength(1);
  }, 30_000);

  it.each([
    [400, /3 photos/],
    [413, /10 MB.*Download the square card/],
    [415, /format.*Download the square card/],
    [403, /reconnect/i],
    [500, /try again/i],
    [503, /try again/i],
  ])("turns Hevy's %i into a message and lets the lifter try again", async (status, message) => {
    postStatus = status;
    const id = await newEntry(owner);
    const res = await post(id);
    expect(res.status).toBe(status >= 500 ? 502 : status);
    expect((await res.json()).error).toMatch(message);
    expect(await attachedAt(id)).toBeNull();
    expect(await pending(id)).toBeNull();
  }, 30_000);

  /** Hevy takes the upload but answers after our timeout (QA 36): the image may be there, so the claim stays. */
  const hevyHangsOnUpload = (landed: boolean) => {
    // The real timeout is HEVY_TIMEOUT_MS; shortened so the test doesn't wait 8 s.
    const timeout = AbortSignal.timeout.bind(AbortSignal);
    vi.spyOn(AbortSignal, "timeout").mockImplementation(() => timeout(50));
    vi.stubGlobal("fetch", vi.fn((input: URL | string, init: RequestInit = {}) => {
      if (new URL(input).protocol === "data:") return realFetch(input, init);
      if (init.method !== "POST") return fetchMock(input, init);
      calls.push({ url: new URL(input), method: "POST", type: null, bytes: 0 });
      return new Promise((_, reject) => init.signal?.addEventListener("abort", () => {
        if (landed) media++; // Hevy saved it anyway
        reject(init.signal!.reason);
      }));
    }));
  };
  const timedOut = async (id: string, landed: boolean) => {
    media = 1;
    hevyHangsOnUpload(landed);
    const res = await post(id);
    expect(res.status).toBe(502);
    expect((await res.json()).error).toMatch(/try again/i);
    expect(AbortSignal.timeout).toHaveBeenCalledWith(HEVY_TIMEOUT_MS);
    vi.restoreAllMocks();
    vi.stubGlobal("fetch", fetchMock);
    calls = [];
  };

  it("on a timeout keeps the page claimed and remembers how many photos the workout had", async () => {
    const id = await newEntry(owner);
    await timedOut(id, true);
    expect(await attachedAt(id)).toBeInstanceOf(Date);
    expect(await pending(id)).toBe(1);
  }, 30_000);

  it("after a timeout, the retry finds the photo on Hevy and doesn't upload it again", async () => {
    const id = await newEntry(owner);
    await timedOut(id, true);
    const res = await post(id);
    expect(res.status).toBe(201);
    expect(calls.map((c) => `${c.method} ${c.url.pathname}`)).toEqual(["GET /v1/workouts/from-webhook"]);
    expect(await attachedAt(id)).toBeInstanceOf(Date);
    expect(await pending(id)).toBeNull();
    expect((await get(id)).status).toBe(409);
  }, 30_000);

  it("after a timeout, opening the preview finds the photo on Hevy and turns the button off", async () => {
    const id = await newEntry(owner);
    await timedOut(id, true);
    const res = await get(id);
    expect(res.status).toBe(409);
    expect((await res.json()).error).toMatch(/already/i);
    expect(await pending(id)).toBeNull();
    expect((await post(id)).status).toBe(409);
    expect(calls.filter((c) => c.method === "POST")).toEqual([]);
  }, 30_000);

  it("after a timeout where nothing landed, the retry uploads once", async () => {
    const id = await newEntry(owner);
    await timedOut(id, false);
    const res = await post(id);
    expect(res.status).toBe(201);
    expect(calls.map((c) => `${c.method} ${c.url.pathname}`)).toEqual(["GET /v1/workouts/from-webhook", "POST /v1/workouts/from-webhook/images"]);
    expect(await pending(id)).toBeNull();
  }, 30_000);

  it("after a timeout, the preview frees the page when nothing landed", async () => {
    const id = await newEntry(owner);
    await timedOut(id, false);
    expect((await get(id)).status).toBe(200);
    expect(await attachedAt(id)).toBeNull();
    expect(await pending(id)).toBeNull();
  }, 30_000);

  it("after a timeout, keeps the page pending when Hevy still doesn't answer the check", async () => {
    const id = await newEntry(owner);
    await timedOut(id, true);
    getStatus = 503;
    expect((await post(id)).status).toBe(502);
    expect(calls.filter((c) => c.method === "POST")).toEqual([]);
    expect(await pending(id)).toBe(1);
  }, 30_000);

  it("never uploads a page with no workout, or someone else's", async () => {
    expect((await post(await newEntry(owner, null))).status).toBe(409);
    expect((await post(await newEntry(owner), other)).status).toBe(404);
    expect(calls).toEqual([]);
  });
});
