import { randomBytes } from "node:crypto";
import { like } from "drizzle-orm";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, afterEach, beforeEach, expect, it, vi } from "vitest";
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

it("token recusado: avisa para reconectar", async () => {
  await db.update(lifters).set({ tokenFailedAt: new Date() }).where(like(lifters.hevyUserId, "pagetest-%"));
  const html = await render();
  expect(html).toMatch(/role="alert".*Hevy stopped letting us in/);
  expect(html).toContain('href="/oauth/connect"');
});

it("sem sessão: Connect Hevy", async () => {
  cookie.value = "";
  expect(await render()).toContain("Connect Hevy");
});
