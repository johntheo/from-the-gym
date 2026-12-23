import { randomBytes } from "node:crypto";
import { eq, like } from "drizzle-orm";
import { NextRequest } from "next/server";
import { track } from "@vercel/analytics/server";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db";
import { lifters } from "@/db/schema";
import { decrypt, encrypt } from "@/lib/crypto";
import { HEVY_TOKEN_URL, getAccessToken } from "@/lib/hevy-oauth";
import { SESSION_COOKIE, STATE_COOKIE, signSession, verifySession } from "@/lib/session";
import { GET as callback } from "./callback/route";
import { GET as connect } from "./connect/route";
import { POST as disconnect } from "./disconnect/route";

vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  connection: async () => {},
  // after() só existe dentro de um request do Next: aqui roda na hora, sem segurar a resposta (como o Next).
  after: (cb: () => unknown) => void cb(),
}));

vi.mock("@vercel/analytics/server", () => ({ track: vi.fn(async () => {}) }));

const BASE = "http://localhost:3000";
const HEVY_USER = `test-${randomBytes(4).toString("hex")}`;

/** Hevy de mentira: codes e refresh tokens de uso único, como a real. */
function fakeHevy() {
  const codes = new Set(["good-code"]);
  const liveRefresh = new Set<string>();
  const calls: URLSearchParams[] = [];
  let n = 0;
  let failNext = false;

  const issue = (withUser: boolean) => {
    n += 1;
    const refresh = `refresh-${n}`;
    liveRefresh.add(refresh);
    return {
      access_token: `access-${n}`,
      token_type: "Bearer",
      expires_in: 3600,
      refresh_token: refresh,
      ...(withUser ? { user_id: HEVY_USER, username: "jane_lifts", profile_pic: null } : {}),
    };
  };

  const fetchMock = vi.fn(async (url: string, init: RequestInit) => {
    expect(url).toBe(HEVY_TOKEN_URL);
    const body = new URLSearchParams(init.body as URLSearchParams);
    calls.push(body);
    await new Promise((r) => setTimeout(r, 20)); // latência, para expor corridas
    if (failNext) {
      failNext = false;
      return new Response("{}", { status: 500 });
    }
    if (body.get("client_id") !== "cid" || body.get("client_secret") !== "csecret") {
      return Response.json({ error: "invalid_client" }, { status: 401 });
    }
    if (body.get("grant_type") === "authorization_code" && codes.delete(body.get("code") ?? "")) {
      return Response.json(issue(true));
    }
    if (body.get("grant_type") === "refresh_token" && liveRefresh.delete(body.get("refresh_token") ?? "")) {
      return Response.json(issue(false));
    }
    return Response.json({ error: "invalid_grant" }, { status: 400 });
  });

  return { fetchMock, calls, failNextRequest: () => (failNext = true) };
}

let hevy: ReturnType<typeof fakeHevy>;

beforeEach(() => {
  vi.stubEnv("HEVY_CLIENT_ID", "cid");
  vi.stubEnv("HEVY_CLIENT_SECRET", "csecret");
  vi.stubEnv("HEVY_REDIRECT_URI", `${BASE}/oauth/callback`);
  vi.stubEnv("SESSION_SECRET", "session-secret-de-teste");
  vi.stubEnv("TOKEN_ENCRYPTION_KEY", randomBytes(32).toString("base64"));
  hevy = fakeHevy();
  vi.mocked(track).mockClear();
  vi.stubGlobal("fetch", hevy.fetchMock);
});

afterEach(async () => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  await db.delete(lifters).where(like(lifters.hevyUserId, "test-%"));
});

afterAll(async () => {
  await db.$client.end();
});

const req = (path: string, cookies: Record<string, string> = {}, method = "GET") =>
  new NextRequest(`${BASE}${path}`, {
    method,
    headers: { cookie: Object.entries(cookies).map(([k, v]) => `${k}=${v}`).join("; ") },
  });

async function connectFlow() {
  const res = await connect();
  const state = new URL(res.headers.get("location")!).searchParams.get("state")!;
  const cb = await callback(req(`/oauth/callback?code=good-code&state=${state}`, { [STATE_COOKIE]: state }));
  return { cb, session: cb.cookies.get(SESSION_COOKIE)?.value };
}

const row = async () => (await db.select().from(lifters).where(eq(lifters.hevyUserId, HEVY_USER)))[0];

describe("connect", () => {
  it("manda para o authorize da Hevy com client_id, redirect_uri e um state guardado em cookie", async () => {
    const res = await connect();
    const url = new URL(res.headers.get("location")!);
    expect(`${url.origin}${url.pathname}`).toBe("https://hevy.com/oauth/authorize");
    expect(url.searchParams.get("client_id")).toBe("cid");
    expect(url.searchParams.get("redirect_uri")).toBe(`${BASE}/oauth/callback`);
    const state = url.searchParams.get("state");
    expect(state).toMatch(/^[\w-]{20,}$/);
    expect(res.cookies.get(STATE_COOKIE)).toMatchObject({ value: state, httpOnly: true });
  });
});

describe("callback", () => {
  it("troca o code, salva os tokens criptografados e abre a sessão do lifter", async () => {
    const { cb, session } = await connectFlow();

    expect(cb.headers.get("location")).toBe(`${BASE}/`);
    expect(hevy.calls[0].get("grant_type")).toBe("authorization_code");
    expect(hevy.calls[0].get("code")).toBe("good-code");

    const l = await row();
    expect(l.username).toBe("jane_lifts");
    expect(l.accessToken).not.toContain("access-1");
    expect(l.refreshToken).not.toContain("refresh-1");
    expect(decrypt(l.accessToken)).toBe("access-1");
    expect(decrypt(l.refreshToken)).toBe("refresh-1");
    expect(verifySession(session)).toBe(l.id);
  });

  it("reconectar atualiza o mesmo lifter em vez de duplicar", async () => {
    const first = await connectFlow();
    hevy = fakeHevy();
    vi.stubGlobal("fetch", hevy.fetchMock);
    const second = await connectFlow();
    expect(verifySession(second.session)).toBe(verifySession(first.session));
    expect(await db.select().from(lifters).where(eq(lifters.hevyUserId, HEVY_USER))).toHaveLength(1);
  });

  it("recusa state diferente do cookie sem chamar a Hevy", async () => {
    const res = await callback(req("/oauth/callback?code=good-code&state=a", { [STATE_COOKIE]: "b" }));
    expect(new URL(res.headers.get("location")!).searchParams.get("error")).toBe("state");
    expect(hevy.fetchMock).not.toHaveBeenCalled();
    expect(res.cookies.get(SESSION_COOKIE)).toBeUndefined();
  });

  it("recusa callback sem cookie de state", async () => {
    const res = await callback(req("/oauth/callback?code=good-code&state=a"));
    expect(new URL(res.headers.get("location")!).searchParams.get("error")).toBe("state");
  });

  it("lifter que recusa na Hevy volta com error=denied e nada é salvo", async () => {
    const res = await callback(req("/oauth/callback?error=access_denied&state=s", { [STATE_COOKIE]: "s" }));
    expect(new URL(res.headers.get("location")!).searchParams.get("error")).toBe("denied");
    expect(await row()).toBeUndefined();
  });

  it("code inválido não abre sessão", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await callback(req("/oauth/callback?code=used&state=s", { [STATE_COOKIE]: "s" }));
    expect(new URL(res.headers.get("location")!).searchParams.get("error")).toBe("hevy");
    expect(res.cookies.get(SESSION_COOKIE)).toBeUndefined();
  });
});

describe("getAccessToken (refresh com rotação)", () => {
  const expire = (id: string) =>
    db.update(lifters).set({ accessTokenExpiresAt: new Date(Date.now() - 1000) }).where(eq(lifters.id, id));

  it("usa o token salvo enquanto ele vale", async () => {
    const { session } = await connectFlow();
    expect(await getAccessToken(verifySession(session)!)).toBe("access-1");
    expect(hevy.calls).toHaveLength(1); // só a troca do code
  });

  it("depois de 1 h faz refresh, grava o refresh token novo e o próximo refresh usa ele", async () => {
    const { session } = await connectFlow();
    const id = verifySession(session)!;

    await expire(id);
    expect(await getAccessToken(id)).toBe("access-2");
    expect(hevy.calls[1].get("refresh_token")).toBe("refresh-1");
    expect(decrypt((await row()).refreshToken)).toBe("refresh-2");

    await expire(id);
    expect(await getAccessToken(id)).toBe("access-3");
    expect(hevy.calls[2].get("refresh_token")).toBe("refresh-2");
  });

  it("dois pedidos simultâneos fazem um refresh só (o refresh token é de uso único)", async () => {
    const { session } = await connectFlow();
    const id = verifySession(session)!;
    await expire(id);

    const tokens = await Promise.all([getAccessToken(id), getAccessToken(id), getAccessToken(id)]);
    expect(tokens).toEqual(["access-2", "access-2", "access-2"]);
    expect(hevy.calls.filter((c) => c.get("grant_type") === "refresh_token")).toHaveLength(1);
  });

  it("se a Hevy falha no refresh, mantém os tokens antigos", async () => {
    const { session } = await connectFlow();
    const id = verifySession(session)!;
    await expire(id);
    hevy.failNextRequest();

    await expect(getAccessToken(id)).rejects.toThrow("HTTP 500");
    expect(decrypt((await row()).refreshToken)).toBe("refresh-1");
  });
});

describe("disconnect", () => {
  it("apaga o lifter e os tokens e limpa o cookie de sessão", async () => {
    const { session } = await connectFlow();
    const res = await disconnect(req("/oauth/disconnect", { [SESSION_COOKIE]: session! }, "POST"));

    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe(`${BASE}/`);
    expect(res.cookies.get(SESSION_COOKIE)?.value).toBe("");
    expect(await row()).toBeUndefined();
  });

  it("ignora cookie de sessão forjado", async () => {
    const { session } = await connectFlow();
    const id = verifySession(session)!;
    await disconnect(req("/oauth/disconnect", { [SESSION_COOKIE]: `${id}.forjado` }, "POST"));
    expect(await row()).toBeDefined();
  });
});

describe("analytics (Vercel Web Analytics)", () => {
  const events = () => vi.mocked(track).mock.calls.map(([name, props]) => [name, props]);

  it("conectar manda hevy_connected sem propriedades, e o cookie de sessão não vai junto", async () => {
    await connectFlow();
    expect(events()).toEqual([["hevy_connected", undefined]]);
    expect(JSON.stringify(vi.mocked(track).mock.calls[0][2])).not.toMatch(/cookie|session|oauth_state/i);
  });

  it("falhas mandam hevy_connect_failed só com o motivo", async () => {
    await callback(req("/oauth/callback?code=good-code&state=a", { [STATE_COOKIE]: "b" }));
    await callback(req("/oauth/callback?error=access_denied&state=s", { [STATE_COOKIE]: "s" }));
    await callback(req("/oauth/callback?code=used&state=s", { [STATE_COOKIE]: "s" }));
    expect(events()).toEqual([
      ["hevy_connect_failed", { reason: "state" }],
      ["hevy_connect_failed", { reason: "denied" }],
      ["hevy_connect_failed", { reason: "hevy" }],
    ]);
  });

  it("endpoint do analytics que não responde não segura o login nem o disconnect", async () => {
    vi.mocked(track).mockImplementation(() => new Promise(() => {}));
    const { cb, session } = await connectFlow();
    expect(cb.status).toBe(307);
    expect((await disconnect(req("/oauth/disconnect", { [SESSION_COOKIE]: session! }, "POST"))).status).toBe(303);
    vi.mocked(track).mockImplementation(async () => {});
  });

  it("nenhum evento leva a query do callback (code e state), nem pela URL do request context da Vercel", async () => {
    const CONTEXT = Symbol.for("@vercel/request-context");
    const holder = globalThis as { [CONTEXT]?: unknown };
    const seen: unknown[] = [];
    vi.mocked(track).mockImplementation(async (_name, _props, options) => {
      seen.push((holder[CONTEXT] as { get: () => { url?: string } }).get().url, options);
    });
    holder[CONTEXT] = { get: () => ({ url: `${BASE}/oauth/callback?code=good-code&state=s` }) };
    try {
      await callback(req("/oauth/callback?code=good-code&state=a", { [STATE_COOKIE]: "b" }));
      await connectFlow();
    } finally {
      delete holder[CONTEXT];
      vi.mocked(track).mockImplementation(async () => {});
    }
    expect(seen).toHaveLength(4);
    expect(JSON.stringify(seen)).not.toMatch(/code|state=|\?/);
    expect(seen[1]).toMatchObject({ headers: { referer: `${BASE}/oauth/callback` } });
  });

  it("disconnect manda hevy_disconnect; com cookie forjado, nada", async () => {
    const { session } = await connectFlow();
    vi.mocked(track).mockClear();
    await disconnect(req("/oauth/disconnect", { [SESSION_COOKIE]: `${session}x` }, "POST"));
    expect(events()).toEqual([]);
    await disconnect(req("/oauth/disconnect", { [SESSION_COOKIE]: session! }, "POST"));
    expect(events()).toEqual([["hevy_disconnect", undefined]]);
  });
});

describe("crypto e sessão", () => {
  it("criptografia detecta adulteração", () => {
    const blob = Buffer.from(encrypt("segredo"), "base64");
    blob[blob.length - 1] ^= 1;
    expect(() => decrypt(blob.toString("base64"))).toThrow();
  });

  it("sessão assinada com outro secret não vale", () => {
    const cookie = signSession("abc");
    vi.stubEnv("SESSION_SECRET", "outro");
    expect(verifySession(cookie)).toBeNull();
  });
});
