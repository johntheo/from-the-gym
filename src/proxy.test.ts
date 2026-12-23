import { randomBytes } from "node:crypto";
import { like } from "drizzle-orm";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/db";
import { entries, lifters } from "@/db/schema";
import { SESSION_COOKIE, signSession } from "@/lib/session";
import { proxy } from "./proxy";

let owner = "";
let other = "";
let entryId = "";

const newLifter = async () =>
  (
    await db
      .insert(lifters)
      .values({
        hevyUserId: `proxytest-${randomBytes(4).toString("hex")}`,
        username: "jane_lifts",
        accessToken: "unused",
        refreshToken: "unused",
        accessTokenExpiresAt: new Date(Date.now() + 3600_000),
      })
      .returning()
  )[0].id;

beforeAll(async () => {
  vi.stubEnv("SESSION_SECRET", "session-secret-de-teste");
  owner = await newLifter();
  other = await newLifter();
  [{ id: entryId }] = await db
    .insert(entries)
    .values({ lifterId: owner, kind: "entry", fact: "longestGap", type: "longestGap", character: "the-locker", role: "noir", text: "66 days.", source: "fallback" })
    .returning();
});

afterAll(async () => {
  await db.delete(lifters).where(like(lifters.hevyUserId, "proxytest-%"));
  await db.$client.end();
});

const visit = (id: string, lifterId?: string) => {
  const req = new NextRequest(`http://localhost:3000/entries/${id}`);
  if (lifterId) req.cookies.set(SESSION_COOKIE, signSession(lifterId));
  return proxy(req);
};
// O rewrite para a página de not-found prerenderizada é o que faz a resposta sair como HTTP 404.
const notFoundRewrite = (res: Response | undefined) => res?.headers.get("x-middleware-rewrite");

it("a entrada do próprio lifter segue para a página", async () => {
  expect(await visit(entryId, owner)).toBeUndefined();
});

it("sem sessão, de outro lifter, inexistente ou id inválido: reescreve para o 404 antes de renderizar", async () => {
  for (const res of [await visit(entryId), await visit(entryId, other), await visit(crypto.randomUUID(), owner), await visit("xyz", owner)]) {
    expect(notFoundRewrite(res)).toBe("http://localhost:3000/_not-found");
  }
});

describe("CSRF: POST e DELETE só da própria origem", () => {
  const send = (path: string, headers: Record<string, string>, method = "POST") =>
    proxy(new NextRequest(`http://localhost:3000${path}`, { method, headers: { host: "localhost:3000", ...headers } }));

  it("outra origem (ou origem opaca) leva 403 em todo formulário e rota JSON", async () => {
    for (const path of ["/erase", "/oauth/disconnect", "/push/subscribe", "/push/recado", `/entries/${entryId}/attach`]) {
      expect((await send(path, { origin: "https://evil.example" }))?.status, path).toBe(403);
      expect((await send(path, { origin: "null" }))?.status, path).toBe(403);
    }
    expect((await send("/push/subscribe", { origin: "https://evil.example" }, "DELETE"))?.status).toBe(403);
    expect((await send("/erase", { referer: "https://evil.example/page" }))?.status).toBe(403);
    // Same name, other port: another origin.
    expect((await send("/erase", { origin: "http://localhost:4000" }))?.status).toBe(403);
  });

  it("a mesma origem passa (também atrás do proxy da Vercel, que manda x-forwarded-host)", async () => {
    expect(await send("/erase", { origin: "http://localhost:3000" })).toBeUndefined();
    expect(await send("/erase", { referer: "http://localhost:3000/" })).toBeUndefined();
    expect(await send("/erase", { origin: "https://fromthegym.app", host: "internal:3000", "x-forwarded-host": "fromthegym.app" })).toBeUndefined();
    // GET da página da entrada continua no caminho do 404.
    expect(await visit(entryId, owner)).toBeUndefined();
  });
});
