import { randomBytes } from "node:crypto";
import { and, eq, like } from "drizzle-orm";
import { NextRequest } from "next/server";
import { track } from "@vercel/analytics/server";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as erase } from "@/app/erase/route";
import { db } from "@/db";
import { entries, exerciseTemplates, lifters, pushSubscriptions, webhookDeliveries, workouts } from "@/db/schema";
import { encrypt } from "./crypto";
import { deleteLifter, HEVY_TIMEOUT_MS } from "./hevy-oauth";
import { HEVY_API_URL, syncLifter } from "./hevy-sync";
import { SESSION_COOKIE, signSession } from "./session";

vi.mock("@vercel/analytics/server", () => ({ track: vi.fn(async () => {}) }));
// after() só existe dentro de um request do Next: aqui roda na hora, sem segurar a resposta (como o Next).
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: (cb: () => unknown) => void cb() }));

const workout = (id: string, updated = "2026-12-01T10:00:00Z") => ({
  id,
  title: `Treino ${id}`,
  start_time: "2026-12-01T09:00:00Z",
  end_time: "2026-12-01T10:00:00Z",
  updated_at: updated,
  created_at: "2026-12-01T10:00:00Z",
  exercises: [],
});

/** API da Hevy de mentira: paginação, exercise_templates e /v1/workouts/events?since=. */
function fakeHevyApi(nWorkouts: number, nTemplates: number) {
  const ws = Array.from({ length: nWorkouts }, (_, i) => workout(`w${i + 1}`));
  const ts = Array.from({ length: nTemplates }, (_, i) => ({ id: `t${i + 1}`, title: `Exercise ${i + 1}` }));
  let events: object[] = [];
  let failWith = 0;
  const urls: URL[] = [];

  const page = (items: object[], key: string, url: URL, max: number) => {
    const size = Number(url.searchParams.get("pageSize"));
    const n = Number(url.searchParams.get("page"));
    expect(size).toBeLessThanOrEqual(max);
    const page_count = Math.ceil(items.length / size);
    if (n > Math.max(page_count, 1)) return new Response("Page not found", { status: 404 });
    return Response.json({ page: n, page_count, [key]: items.slice((n - 1) * size, n * size) });
  };

  const fetchMock = vi.fn(async (input: URL, init: RequestInit) => {
    const url = new URL(input);
    urls.push(url);
    expect(url.origin).toBe(HEVY_API_URL);
    expect(new Headers(init.headers).get("authorization")).toBe("Bearer access-ok");
    if (failWith) return new Response("{}", { status: failWith });
    if (url.pathname === "/v1/workouts") return page(ws, "workouts", url, 10);
    if (url.pathname === "/v1/exercise_templates") return page(ts, "exercise_templates", url, 100);
    if (url.pathname === "/v1/workouts/events") return page(events, "events", url, 10);
    return new Response("{}", { status: 404 });
  });

  return {
    fetchMock,
    urls,
    setEvents: (e: object[]) => (events = e),
    fail: (status: number) => (failWith = status),
  };
}

let api: ReturnType<typeof fakeHevyApi>;
let lifterId: string;

async function newLifter() {
  const [l] = await db
    .insert(lifters)
    .values({
      hevyUserId: `synctest-${randomBytes(4).toString("hex")}`,
      username: "jane_lifts",
      accessToken: encrypt("access-ok"),
      refreshToken: encrypt("refresh-ok"),
      accessTokenExpiresAt: new Date(Date.now() + 3600_000),
    })
    .returning({ id: lifters.id });
  return l.id;
}

const cachedIds = async (id = lifterId) =>
  (await db.select({ id: workouts.id }).from(workouts).where(eq(workouts.lifterId, id))).map((r) => r.id).sort();
const cachedTemplates = async () =>
  (await db.select().from(exerciseTemplates).where(eq(exerciseTemplates.lifterId, lifterId))).length;
const syncedAt = async () =>
  (await db.select({ s: lifters.syncedAt }).from(lifters).where(eq(lifters.id, lifterId)))[0]?.s;

function useApi(nWorkouts: number, nTemplates: number) {
  api = fakeHevyApi(nWorkouts, nTemplates);
  vi.stubGlobal("fetch", api.fetchMock);
}

beforeEach(async () => {
  vi.stubEnv("TOKEN_ENCRYPTION_KEY", randomBytes(32).toString("base64"));
  vi.stubEnv("SESSION_SECRET", "session-secret-de-teste");
  lifterId = await newLifter();
  useApi(23, 150);
});

afterEach(async () => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  await db.delete(lifters).where(like(lifters.hevyUserId, "synctest-%"));
});

afterAll(async () => {
  await db.$client.end();
});

describe("primeiro sync", () => {
  it("baixa todos os treinos (10 por página) e os exercise templates", async () => {
    // Outro lifter com um treino "w1" no banco não pode atrapalhar a leitura.
    const other = await newLifter();
    await db.insert(workouts).values({ lifterId: other, id: "w1", startTime: new Date(0), data: { title: "De outro" } });
    await syncLifter(lifterId);

    expect(await cachedIds()).toHaveLength(23);
    expect(await cachedTemplates()).toBe(150);
    const workoutPages = api.urls.filter((u) => u.pathname === "/v1/workouts");
    expect(workoutPages.map((u) => u.searchParams.get("page"))).toEqual(["1", "2", "3"]);
    expect(workoutPages.every((u) => u.searchParams.get("pageSize") === "10")).toBe(true);
    expect(await syncedAt()).toBeInstanceOf(Date);

    const [w] = await db.select().from(workouts).where(and(eq(workouts.lifterId, lifterId), eq(workouts.id, "w1")));
    expect(w.data).toMatchObject({ title: "Treino w1" });
    expect(w.startTime.toISOString()).toBe("2026-12-01T09:00:00.000Z");
  });

  it("conta Hevy vazia termina sem erro", async () => {
    useApi(0, 0);
    await syncLifter(lifterId);
    expect(await cachedIds()).toEqual([]);
    expect(await syncedAt()).toBeInstanceOf(Date);
  });

  it("se a Hevy falha, não grava nada nem avança o cursor", async () => {
    api.fail(500);
    await expect(syncLifter(lifterId)).rejects.toThrow("HTTP 500");
    expect(await cachedIds()).toEqual([]);
    expect(await syncedAt()).toBeNull();
  });
});

describe("Hevy que aceita a conexão e não responde", () => {
  it("o sync desiste no timeout e não avança o cursor (nada de primeiro sync preso)", async () => {
    // O timeout real é HEVY_TIMEOUT_MS; aqui encurtamos para o teste não esperar 8 s.
    const timeout = AbortSignal.timeout.bind(AbortSignal);
    vi.spyOn(AbortSignal, "timeout").mockImplementation(() => timeout(50));
    vi.stubGlobal("fetch", vi.fn((_: URL, init: RequestInit) => new Promise((_, reject) => init.signal?.addEventListener("abort", () => reject(init.signal!.reason)))));
    await expect(syncLifter(lifterId)).rejects.toThrow(/timed out|aborted/i);
    expect(AbortSignal.timeout).toHaveBeenCalledWith(HEVY_TIMEOUT_MS);
    expect(await syncedAt()).toBeNull();
    vi.restoreAllMocks();
  }, 2_000);
});

describe("token recusado pela API", () => {
  const tokenFailedAt = async () =>
    (await db.select({ t: lifters.tokenFailedAt }).from(lifters).where(eq(lifters.id, lifterId)))[0]?.t;

  it("401 com access token ainda válido marca token_failed_at (entra na retenção)", async () => {
    api.fail(401);
    await expect(syncLifter(lifterId)).rejects.toThrow("HTTP 401");
    expect(await tokenFailedAt()).toBeInstanceOf(Date);
  });

  it("500 não marca; sync que volta a funcionar limpa a marca", async () => {
    api.fail(500);
    await expect(syncLifter(lifterId)).rejects.toThrow("HTTP 500");
    expect(await tokenFailedAt()).toBeNull();

    await db.update(lifters).set({ tokenFailedAt: new Date() }).where(eq(lifters.id, lifterId));
    api.fail(0);
    await syncLifter(lifterId);
    expect(await tokenFailedAt()).toBeNull();
  });
});

describe("sync por eventos", () => {
  it("apagar um treino na Hevy faz ele sumir do cache na próxima sincronização", async () => {
    await syncLifter(lifterId);
    const cursor = (await syncedAt())!;
    api.urls.length = 0;
    api.setEvents([
      { type: "deleted", id: "w3", deleted_at: "2026-12-02T10:00:00Z" },
      { type: "updated", workout: { ...workout("w5", "2026-12-02T11:00:00Z"), title: "Editado" } },
      { type: "updated", workout: workout("w99", "2026-12-02T12:00:00Z") },
    ]);

    await syncLifter(lifterId);

    const ids = await cachedIds();
    expect(ids).not.toContain("w3");
    expect(ids).toContain("w99");
    expect(ids).toHaveLength(23);
    const [w5] = await db.select().from(workouts).where(and(eq(workouts.lifterId, lifterId), eq(workouts.id, "w5")));
    expect(w5.data).toMatchObject({ title: "Editado" });

    // Só chama events, com since = cursor menos a margem de relógio.
    expect(api.urls.every((u) => u.pathname === "/v1/workouts/events")).toBe(true);
    const since = new Date(api.urls[0].searchParams.get("since")!);
    expect(cursor.getTime() - since.getTime()).toBe(5 * 60_000);
    expect((await syncedAt())!.getTime()).toBeGreaterThan(cursor.getTime());
  });

  it("editado e depois apagado: vale o último evento, mesmo fora de ordem", async () => {
    await syncLifter(lifterId);
    api.setEvents([
      { type: "deleted", id: "w7", deleted_at: "2026-12-03T10:00:00Z" },
      { type: "updated", workout: workout("w7", "2026-12-02T10:00:00Z") },
    ]);
    await syncLifter(lifterId);
    expect(await cachedIds()).not.toContain("w7");
  });

  it("eventos em várias páginas", async () => {
    await syncLifter(lifterId);
    api.setEvents(Array.from({ length: 12 }, (_, i) => ({ type: "deleted", id: `w${i + 1}` })));
    await syncLifter(lifterId);
    expect(await cachedIds()).toHaveLength(11);
  });

  it("não mexe no cache de outro lifter", async () => {
    const other = await newLifter();
    await syncLifter(lifterId);
    await syncLifter(other);
    api.setEvents([{ type: "deleted", id: "w1" }]);
    await syncLifter(lifterId);
    expect(await cachedIds(other)).toContain("w1");
  });
});

describe("Erase my data", () => {
  const eraseReq = (cookie: string) =>
    new NextRequest("http://localhost:3000/erase", { method: "POST", headers: { cookie: `${SESSION_COOKIE}=${cookie}` } });

  it("endpoint do analytics que não responde não segura o Erase", async () => {
    vi.mocked(track).mockImplementationOnce(() => new Promise(() => {}));
    expect((await erase(eraseReq(signSession(lifterId)))).status).toBe(303);
    vi.mocked(track).mockClear();
  });

  it("apaga o cache e as entradas, mantém a conexão e o histórico antigo não volta", async () => {
    await syncLifter(lifterId);
    await db.insert(entries).values({ lifterId, kind: "entry", fact: "crutch", type: "crutch", character: "the-barbell", role: "clingy", text: "9", source: "fallback" });
    const res = await erase(eraseReq(signSession(lifterId)));

    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe("http://localhost:3000/?erased=1");
    expect(vi.mocked(track).mock.calls.map(([name, props]) => [name, props])).toEqual([["erase_data", undefined]]);
    expect(res.cookies.get(SESSION_COOKIE)).toBeUndefined();
    expect(await cachedIds()).toEqual([]);
    expect(await cachedTemplates()).toBe(0);
    expect(await db.select().from(entries).where(eq(entries.lifterId, lifterId))).toEqual([]);
    expect(await syncedAt()).toBeInstanceOf(Date); // conexão e cursor continuam

    api.setEvents([{ type: "updated", workout: workout("w-novo", "2026-12-24T10:00:00Z") }]);
    await syncLifter(lifterId);
    expect(await cachedIds()).toEqual(["w-novo"]);
  });

  it("nenhum recado sai depois: esquece os navegadores e as páginas do webhook que falharam", async () => {
    const endpoint = `https://fcm.googleapis.com/fcm/send/${lifterId}`;
    await db.insert(pushSubscriptions).values({ lifterId, endpoint, p256dh: "p", auth: "a", timeZone: "UTC" });
    const workoutId = `synctest-${lifterId}`;
    await db.insert(webhookDeliveries).values({ workoutId, lifterId, failedAt: new Date() });
    await db.update(lifters).set({ timeZone: "America/Sao_Paulo" }).where(eq(lifters.id, lifterId));

    await erase(eraseReq(signSession(lifterId)));
    expect((await db.select({ tz: lifters.timeZone }).from(lifters).where(eq(lifters.id, lifterId)))[0].tz).toBeNull();
    expect(await db.select().from(pushSubscriptions).where(eq(pushSubscriptions.lifterId, lifterId))).toEqual([]);
    // The row stays (dedupe), without the lifter and with nothing to retry.
    expect(await db.select().from(webhookDeliveries).where(eq(webhookDeliveries.workoutId, workoutId))).toMatchObject([{ lifterId: null, failedAt: null }]);
    await db.delete(webhookDeliveries).where(eq(webhookDeliveries.workoutId, workoutId));
  });

  it("ignora cookie de sessão forjado", async () => {
    await syncLifter(lifterId);
    await erase(eraseReq(`${lifterId}.forjado`));
    expect(await cachedIds()).toHaveLength(23);
  });
});

it("Disconnect & delete everything apaga também o cache (cascade)", async () => {
  await syncLifter(lifterId);
  await deleteLifter(lifterId);
  expect(await cachedIds()).toEqual([]);
});
