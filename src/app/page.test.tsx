import { randomBytes } from "node:crypto";
import { like } from "drizzle-orm";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db";
import { entries, lifters, workouts } from "@/db/schema";
import { encrypt } from "@/lib/crypto";
import { signSession } from "@/lib/session";

const cookie = vi.hoisted(() => ({ value: "", read: "" }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: (name: string) => ({ value: name === "ftg_notes_read" ? cookie.read : cookie.value }) }) }));
// connection(): resolve na request real; num prerender (Partial Prefetching) nunca resolve.
const request = vi.hoisted(() => ({ connection: () => Promise.resolve() }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {}, connection: () => request.connection() }));
// O Erased só preenche o aviso depois de hidratar (erased.test.tsx); aqui queremos ver o texto.
// RecadoButtons (client) shows up once there's a Logbook; outside the app router useRouter throws.
vi.mock("next/navigation", async (orig) => ({ ...(await orig<typeof import("next/navigation")>()), useRouter: () => ({ refresh: () => {} }) }));
vi.mock("./erased", () => ({ Erased: ({ children }: { children: ReactNode }) => children }));
const { default: Home } = await import("./page");

/** Renderiza a home: o Connection é async (só roda no RSC), então chamamos ele na mão. */
async function tree(params: { error?: string; erased?: string } = {}) {
  const resolve = async (node: ReactNode): Promise<ReactNode> => {
    if (Array.isArray(node)) return Promise.all(node.map(resolve));
    if (!isValidElement(node)) return node;
    const el = node as ReactElement<{ children?: ReactNode }>;
    if (typeof el.type === "function" && el.type.constructor.name === "AsyncFunction") {
      return resolve(await (el.type as (p: unknown) => Promise<ReactNode>)(el.props));
    }
    return { ...el, props: { ...el.props, children: await resolve(el.props.children) } } as ReactElement;
  };
  return resolve(Home({ searchParams: Promise.resolve(params) }));
}
const render = async (params: { error?: string; erased?: string } = {}) => renderToStaticMarkup(await tree(params));

/** The first element whose children are exactly `text`. */
const findByText = (node: ReactNode, text: string): ReactElement | undefined => {
  if (Array.isArray(node)) return node.map((n) => findByText(n, text)).find(Boolean);
  if (!isValidElement<{ children?: ReactNode }>(node)) return undefined;
  return node.props.children === text ? node : findByText(node.props.children, text);
};

let lifterId: string;
/** Só o <main>: a folha do menu (um <dialog> fechado) também está no HTML. */
// A workout with no exercises: no facts, so the Logbook keeps the bilhetes the test wrote.
const bare = { id: "w1", title: "", start_time: "2026-11-01T12:00:00Z", end_time: "2026-11-01T13:00:00Z", exercises: [] };
const main = (html: string) => html.slice(html.indexOf("<main"), html.indexOf("</main>"));
const entry = (fields: Partial<typeof entries.$inferInsert> = {}) =>
  db.insert(entries).values({ lifterId, kind: "entry", fact: "f", type: "t", character: "the-barbell", role: "noir", text: "100 kg for 5.", source: "fallback", ...fields });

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
      syncedAt: new Date(),
    })
    .returning({ id: lifters.id });
  lifterId = l.id;
  cookie.value = signSession(lifterId);
  // Nunca a Hevy de verdade: por padrão, nenhum evento novo.
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ page: 1, page_count: 0, events: [] })));
});

afterEach(async () => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  request.connection = () => Promise.resolve();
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
  // Nada focável entre a barra e o botão de reconectar.
  expect(html.slice(html.indexOf("</header>"), html.indexOf(alert))).not.toMatch(/<(a|button|summary|input)\b/);
  expect(html).not.toContain('role="alert"');
  expect(html).toContain("Hevy stopped answering for jane_lifts.");
  expect(html).not.toContain("Connected to Hevy as");
});

describe("já sincronizado, a Hevy passa a recusar o token", () => {
  it("o aviso de reconexão aparece já nesta visita, sem a piada de conta vazia", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 401 })));
    const html = await render();
    expect(html).toContain("Reconnect Hevy");
    expect(html).not.toContain("0 workouts");
  });

  it("Hevy fora do ar não vira aviso: o cache continua aparecendo", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 503 })));
    const html = await render();
    expect(html).not.toContain("HEVY DIDN&#x27;T ANSWER");
    expect(html).not.toContain("Reconnect Hevy");
  });
});

it("dados apagados: o aviso diz o próximo passo conforme a Hevy está conectada ou não", async () => {
  expect(await render({ erased: "1" })).toContain("Wiped clean. Hevy is still connected");
  await db.update(lifters).set({ tokenFailedAt: new Date() }).where(like(lifters.hevyUserId, "pagetest-%"));
  const html = await render({ erased: "1" });
  expect(html).toContain("Wiped clean. Reconnect Hevy and your next workout starts a new page.");
  expect(html).not.toContain("still connected");
});

it("sem sessão: começa por um bilhete de exemplo com selo, uma linha de copy e o Connect Hevy", async () => {
  cookie.value = "";
  const m = main(await render());
  const stamp = m.indexOf("Example, not real data");
  expect(stamp).toBeGreaterThan(-1);
  expect(m.indexOf("From an example diary")).toBeGreaterThan(stamp);
  expect(m.indexOf("writes you notes like this one")).toBeGreaterThan(stamp);
  expect(m.indexOf('<a class="tape" href="/oauth/connect">Connect Hevy</a>')).toBeGreaterThan(m.indexOf("writes you notes like this one"));
  expect(m).toContain("Read a whole example diary");
  // Exemplo não tem página para compartilhar.
  expect(m).not.toContain("Share");
});

it("sem sessão: o menu traz Connect Hevy, o exemplo e Privacy, e diz que não é da Hevy", async () => {
  cookie.value = "";
  const html = await render();
  const menu = html.slice(html.indexOf("<dialog"), html.indexOf("</dialog>"));
  expect(html).toMatch(/<button[^>]*aria-haspopup="dialog"[^>]*aria-label="Menu"/);
  expect(menu).toContain('href="/oauth/connect"');
  expect(menu).toContain('href="/example"');
  expect(menu).toContain('href="/privacy"');
  expect(menu).toContain("Works with Hevy. Not made by Hevy.");
});

describe("logado, com páginas", () => {
  it("a barra e o primeiro bilhete, sem título nem texto no meio; cada bilhete tem Share e não é link", async () => {
    await db.insert(workouts).values({ lifterId, id: "w1", startTime: new Date(), data: bare });
    await entry({ createdAt: new Date("2026-11-30T12:00:00Z") });
    await entry({ character: "the-flat-bench", createdAt: new Date("2026-11-23T12:00:00Z") });
    const html = await render();
    const m = main(html);
    expect(html).not.toContain("Your gym kept notes on you.");
    expect(html).not.toContain("Your gym keeps a diary about you.");
    expect(m.slice(0, m.indexOf('class="slip'))).not.toMatch(/<(p|h1|h2)\b(?![^>]*sr-only)/);
    expect(m).not.toContain('href="/entries/');
    expect(m.match(/<button[^>]*aria-haspopup="dialog"[^>]*>.*?Share<\/span><\/button>/g)).toHaveLength(2);
    // Written together on the first visit: the day they were written isn't a workout's day.
    expect(m.match(/Your first page/g)).toHaveLength(2);
    expect(m).not.toContain("Mon, Nov 30");
  });

  it("páginas do webhook na mesma pilha: a mais nova primeiro, com a data; o trio \"Your first page\" no fim", async () => {
    await db.insert(workouts).values({ lifterId, id: "w1", startTime: new Date(), data: bare });
    await entry({ text: "First trio.", createdAt: new Date("2026-11-01T12:00:00Z") });
    await entry({ text: "Older page.", workoutId: "w-a", createdAt: new Date("2026-11-20T12:00:00Z") });
    await entry({ text: "Newest page.", workoutId: "w-b", createdAt: new Date("2026-11-30T23:30:00Z") });
    const m = main(await render());
    const at = (t: string) => m.indexOf(t);
    expect(at("Newest page.")).toBeGreaterThan(-1);
    expect(at("Newest page.")).toBeLessThan(at("Older page."));
    expect(at("Older page.")).toBeLessThan(at("Your first page"));
    // A <time> the browser rewrites in the lifter's zone (the server says UTC).
    expect(m).toContain('<time dateTime="2026-11-30T23:30:00.000Z">Mon, Nov 30</time>');
    expect(m.match(/<time /g)).toHaveLength(2); // one date per page; the trio says "Your first page"
    expect(m).not.toContain("newest pages");
  });

  it("mais de 12 páginas: mostra as 12 mais novas e diz isso", async () => {
    await db.insert(workouts).values({ lifterId, id: "w1", startTime: new Date(), data: bare });
    for (let i = 0; i < 13; i++) await entry({ text: `Page ${String.fromCharCode(65 + i)}.`, workoutId: `w-${i}`, createdAt: new Date(Date.UTC(2026, 10, 1 + i)) });
    const m = main(await render());
    expect(m).toContain("Showing your 12 newest pages.");
    expect(m).toContain("Page M.");
    expect(m).not.toContain("Page A.");
  });

  it("o menu tem recados, textos, dados, Privacy, Erase e Disconnect; nada disso fica na página", async () => {
    const html = await render();
    const menu = html.slice(html.indexOf("<dialog"), html.indexOf("</dialog>"));
    for (const t of ["Notes left for you", "Let your gym text you", 'role="switch"', "Connected to Hevy as jane_lifts", 'href="/privacy"', "Erase my data", "Disconnect &amp; delete everything", "Works with Hevy"])
      expect(menu).toContain(t);
    expect(menu).toMatch(/href="\/notes\?since=\d+"/);
    expect(main(html)).not.toContain("Erase my data");
    expect(html).not.toContain("<footer");
  });

  it("recados novos (depois da última visita): contagem no menu e ponto na barra", async () => {
    await db.update(lifters).set({ lastSeenAt: new Date(Date.now() - 60_000) }).where(like(lifters.hevyUserId, "pagetest-%"));
    await entry({ kind: "note", createdAt: new Date(Date.now() - 120_000) });
    expect(await render()).not.toContain("new</span>");
    await entry({ kind: "note" });
    await entry({ kind: "note" });
    const html = await render();
    expect(html).toContain("2 new</span>");
    expect(html).toMatch(/<button[^>]*aria-label="Menu, 2 new notes"/);
    // Read on /notes (cookie): the menu stops counting them.
    cookie.read = String(Date.now() + 1000);
    const after = await render();
    expect(after).not.toContain("new</span>");
    expect(after).toMatch(/<button[^>]*aria-label="Menu"/);
    cookie.read = "";
  });
});

it("erro do OAuth: bilhete com título (region), não role=alert, antes do Connect", async () => {
  cookie.value = "";
  const html = await render({ error: "denied" });
  const note = html.match(/<section class="note" role="region" aria-labelledby="oauth-error">.*?<\/section>/)?.[0] ?? "";
  expect(note).toMatch(/<h2 id="oauth-error">NOT CONNECTED<\/h2>.*You didn&#x27;t connect Hevy/);
  expect(note).toContain('<a class="tape" href="/oauth/connect">Connect Hevy</a>');
  expect(main(html).match(/Connect Hevy<\/a>/g)).toHaveLength(1);
  expect(html).not.toContain('role="alert"');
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
    const note = html.match(/<section class="note" role="region" aria-labelledby="sync-error">.*?<\/section>/)?.[0] ?? "";
    expect(note).toMatch(/<h2 id="sync-error">HEVY DIDN&#x27;T ANSWER<\/h2>.*couldn&#x27;t read your Hevy/);
    // O botão de tentar de novo é o primeiro focável da página.
    expect(note).toContain('<a class="tape" href="/">Try again</a>');
    expect(html.slice(html.indexOf("</header>"), html.indexOf(note))).not.toMatch(/<(a|button|summary|input)\b/);
    expect(html).not.toContain('role="alert"');
    expect(html).not.toContain("0 workouts");
    expect(html).not.toContain("Reconnect Hevy");
  });

  it("duplo clique em Try again: se o outro sync deu certo, mostra o Logbook e não o erro", async () => {
    await firstVisit();
    // Este request falha, mas o outro (o primeiro clique) já gravou o sync.
    vi.stubGlobal("fetch", vi.fn(async () => {
      await db.update(lifters).set({ syncedAt: new Date() }).where(like(lifters.hevyUserId, "pagetest-%"));
      return new Response("{}", { status: 503 });
    }));
    const html = await render();
    expect(html).not.toContain("HEVY DIDN&#x27;T ANSWER");
  });

  it("Try again é um <a> com recarga completa, não o Link do roteador do cliente (QA 28)", async () => {
    // O Link do Next pode mostrar a resposta antiga num duplo clique; o <a> sempre pede a página de novo.
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 503 })));
    await firstVisit();
    const tryAgain = findByText(await tree(), "Try again");
    expect(tryAgain?.type).toBe("a");
    expect(tryAgain?.props).toMatchObject({ href: "/" });
  });
});

it("prerender do App Shell (connection nunca resolve): não chama a Hevy, nem na primeira visita", async () => {
  const fetch = vi.fn(async () => new Response("{}", { status: 503 }));
  vi.stubGlobal("fetch", fetch);
  await db.update(lifters).set({ syncedAt: null }).where(like(lifters.hevyUserId, "pagetest-%"));
  request.connection = () => new Promise(() => {});
  void render();
  await new Promise((r) => setTimeout(r, 200));
  expect(fetch).not.toHaveBeenCalled();
});

it("sem JS (o streaming do Suspense não troca o fallback): o fallback já traz o Connect Hevy num <noscript>", () => {
  const find = (node: ReactNode): ReactElement<{ fallback: ReactNode }> | undefined => {
    if (Array.isArray(node)) return node.map(find).find(Boolean);
    if (!isValidElement<{ children?: ReactNode; fallback?: ReactNode }>(node)) return undefined;
    return "fallback" in node.props ? (node as ReactElement<{ fallback: ReactNode }>) : find(node.props.children);
  };
  const fallback = renderToStaticMarkup(find(Home({ searchParams: Promise.resolve({}) }))!.props.fallback);
  expect(fallback).toMatch(/<noscript>.*<a class="tape" href="\/oauth\/connect">Connect Hevy<\/a>.*<\/noscript>/);
});
