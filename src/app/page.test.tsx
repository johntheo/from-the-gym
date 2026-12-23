import { randomBytes } from "node:crypto";
import { like } from "drizzle-orm";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db";
import { lifters } from "@/db/schema";
import { encrypt } from "@/lib/crypto";
import { signSession } from "@/lib/session";

const cookie = vi.hoisted(() => ({ value: "" }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => ({ value: cookie.value }) }) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
const { default: Home } = await import("./page");

/** Renderiza a home: o Connection é async (só roda no RSC), então chamamos ele na mão. */
async function render(params: { error?: string; erased?: string } = {}) {
  const resolve = async (node: ReactNode): Promise<ReactNode> => {
    if (Array.isArray(node)) return Promise.all(node.map(resolve));
    if (!isValidElement(node)) return node;
    const el = node as ReactElement<{ children?: ReactNode }>;
    if (typeof el.type === "function" && el.type.constructor.name === "AsyncFunction") {
      return resolve(await (el.type as (p: unknown) => Promise<ReactNode>)(el.props));
    }
    return { ...el, props: { ...el.props, children: await resolve(el.props.children) } } as ReactElement;
  };
  return renderToStaticMarkup(await resolve(Home({ searchParams: Promise.resolve(params) })));
}

let lifterId: string;

beforeEach(async () => {
  vi.stubEnv("TOKEN_ENCRYPTION_KEY", randomBytes(32).toString("base64"));
  vi.stubEnv("SESSION_SECRET", "session-secret-de-teste");
  const [l] = await db
    .insert(lifters)
    .values({
      hevyUserId: `pagetest-${randomBytes(4).toString("hex")}`,
      username: "jane_lifts",
      accessToken: encrypt("a"),
      refreshToken: encrypt("r"),
      accessTokenExpiresAt: new Date(Date.now() + 3600_000),
      syncedAt: new Date(), // sync no after() (mock), sem chamar a Hevy
    })
    .returning({ id: lifters.id });
  lifterId = l.id;
  cookie.value = signSession(lifterId);
});

afterEach(async () => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  await db.delete(lifters).where(like(lifters.hevyUserId, "pagetest-%"));
});

afterAll(async () => {
  await db.$client.end();
});

it("token ok: Connected, sem aviso de reconectar", async () => {
  const html = await render();
  expect(html).toContain("Connected to Hevy as jane_lifts");
  expect(html).not.toContain("Reconnect");
  expect(html).not.toContain('role="alert"');
});

it("token recusado: bilhete com título e botão, primeiro na página, e conta os dias que faltam", async () => {
  await db
    .update(lifters)
    .set({ tokenFailedAt: new Date(Date.now() - 5 * 86_400_000) })
    .where(like(lifters.hevyUserId, "pagetest-%"));
  const html = await render();
  const alert = html.match(/<section class="note alert" role="region" aria-labelledby="hevy-alert">.*?<\/section>/)?.[0] ?? "";
  expect(alert).toContain('<h2 id="hevy-alert">HEVY DISCONNECTED</h2>');
  expect(alert).toContain("deleted within <span class=\"circ\">2</span> days");
  expect(alert).toContain('<a class="tape" href="/oauth/connect">Reconnect Hevy</a>');
  // Nada focável antes do botão de reconectar.
  expect(html.slice(0, html.indexOf(alert))).not.toMatch(/<(a|button|summary|input)\b/);
  expect(html).not.toContain('role="alert"');
  expect(html).toContain("Hevy stopped answering for jane_lifts.");
  expect(html).not.toContain("Connected to Hevy as");
});

it("sem sessão: Connect Hevy", async () => {
  cookie.value = "";
  expect(await render()).toContain("Connect Hevy");
});

it("erro do OAuth: bilhete com título (region), não role=alert, antes do Connect", async () => {
  cookie.value = "";
  const html = await render({ error: "denied" });
  expect(html).toMatch(/<section class="note" role="region" aria-labelledby="error-note"><h2 id="error-note">NOT CONNECTED<\/h2>.*You didn&#x27;t connect Hevy/);
  expect(html).not.toContain('role="alert"');
  expect(html.indexOf("error-note")).toBeLessThan(html.indexOf("Connect Hevy</a>"));
});

describe("primeira visita (synced_at null) com a Hevy falhando", () => {
  const firstVisit = (fields: Partial<typeof lifters.$inferInsert> = {}) =>
    db.update(lifters).set({ syncedAt: null, ...fields }).where(like(lifters.hevyUserId, "pagetest-%"));

  it("token expirado e refresh recusado: pede reconexão, sem a piada de conta vazia", async () => {
    vi.stubEnv("HEVY_CLIENT_ID", "id");
    vi.stubEnv("HEVY_CLIENT_SECRET", "secret");
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 400 })));
    await firstVisit({ accessTokenExpiresAt: new Date(Date.now() - 1000) });
    const html = await render();
    expect(html).toContain("Reconnect Hevy");
    expect(html).not.toContain("0 workouts");
  });

  it("Hevy fora do ar: o Locker avisa que não conseguiu ler, sem a piada de conta vazia", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 503 })));
    await firstVisit();
    const html = await render();
    expect(html).toMatch(/<section class="note" role="region" aria-labelledby="error-note"><h2 id="error-note">HEVY DIDN&#x27;T ANSWER<\/h2>.*couldn&#x27;t read your Hevy/);
    expect(html).not.toContain('role="alert"');
    expect(html).not.toContain("0 workouts");
    expect(html).not.toContain("Reconnect Hevy");
  });
});
