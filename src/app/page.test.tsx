import { randomBytes } from "node:crypto";
import { eq, like } from "drizzle-orm";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db";
import { entries, lifters, webhookDeliveries, workouts } from "@/db/schema";
import { dayKey } from "@/lib/days";
import { FEED_DAYS } from "@/logbook/logbook";
import { encrypt } from "@/lib/crypto";
import { signSession } from "@/lib/session";
import { DiaryAnnouncer, DiaryPoll } from "./diary-client";

const cookie = vi.hoisted(() => ({ value: "", tz: "UTC" }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: (name: string) => ({ value: name === "tz" ? cookie.tz : cookie.value }) }) }));
// connection(): resolve na request real; num prerender (Partial Prefetching) nunca resolve.
const request = vi.hoisted(() => ({ connection: () => Promise.resolve() }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {}, connection: () => request.connection() }));
// O Erased só preenche o aviso depois de hidratar (erased.test.tsx); aqui queremos ver o texto.
// RecadoButtons (client) shows up once there's a Logbook; outside the app router useRouter throws.
vi.mock("next/navigation", async (orig) => ({ ...(await orig<typeof import("next/navigation")>()), useRouter: () => ({ refresh: () => {} }) }));
vi.mock("./erased", () => ({ Erased: ({ children }: { children: ReactNode }) => children }));
const { default: Home } = await import("./page");

/** Renderiza a home: o Connection é async (só roda no RSC), então chamamos ele na mão. */
async function tree(params: { error?: string; erased?: string; days?: string; retry?: string } = {}) {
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
const render = async (params: { error?: string; erased?: string; days?: string; retry?: string } = {}) => renderToStaticMarkup(await tree(params));

/** The first element of this component type, with its props. */
const findType = (node: ReactNode, type: unknown): ReactElement<Record<string, unknown>> | undefined => {
  if (Array.isArray(node)) return node.map((n) => findType(n, type)).find(Boolean);
  if (!isValidElement<{ children?: ReactNode }>(node)) return undefined;
  return node.type === type ? (node as ReactElement<Record<string, unknown>>) : findType(node.props.children, type);
};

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
// The feed buckets a note by its time (UTC here), not its stored day: a note given a day is left on it, at this time of day.
const entry = (fields: Partial<typeof entries.$inferInsert> = {}) =>
  db.insert(entries).values({
    lifterId, kind: "entry", fact: "f", type: "t", character: "the-barbell", role: "noir", text: "100 kg for 5.", source: "fallback",
    ...(fields.day && { createdAt: new Date(Date.parse(fields.day) + (Date.now() % 86_400_000)) }),
    ...fields,
  });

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
      // A lifter whose first diary is written; the first login has its own tests.
      diaryReadyAt: new Date(),
      // Zone already saved, so adoptZone leaves the days these tests set alone (it has its own tests).
      timeZone: "UTC",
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

describe("logado: o diário por dia", () => {
  const DAY = 86_400_000;
  const day = (ago: number) => dayKey(new Date(Date.now() - ago * DAY), "UTC");
  const read = new Date();

  it("Today, Yesterday e depois o dia da semana, o mais novo primeiro; dia sem nota não aparece; nada entre a barra e o Today", async () => {
    await db.insert(workouts).values({ lifterId, id: "w1", startTime: new Date(), data: bare });
    await entry({ text: "Today's page.", day: day(0), readAt: read });
    await entry({ text: "Yesterday's page.", day: day(1), readAt: read });
    await entry({ text: "Older page.", day: "2026-11-30", readAt: read });
    const m = main(await render());
    const at = (t: string) => m.indexOf(t);
    expect(at("Today&#x27;s page.")).toBeLessThan(at("Yesterday&#x27;s page."));
    expect(at("Yesterday&#x27;s page.")).toBeLessThan(at("Older page."));
    expect(m).toMatch(/<h2 class="day-h" id="day-[\d-]+">Today<svg/);
    expect(m).toContain(">Yesterday<svg");
    expect(m).toContain(">Mon, Nov 30<svg");
    expect(m.match(/<section class="day"/g)).toHaveLength(3);
    // Between the bar and "Today": only the sr-only title.
    expect(m.slice(0, m.indexOf("Today<svg"))).not.toMatch(/<p\b|<h1\b(?![^>]*sr-only)/);
    expect(m).not.toContain("Your first page");
    expect(m.match(/Share<\/span><\/button>/g)).toHaveLength(3);
  });

  it("QA 53: um dia de antes do limite com 4 notas mostra todas, a do treino primeiro; o recado compartilha como nota", async () => {
    await db.insert(workouts).values({ lifterId, id: "w1", startTime: new Date(), data: { ...bare, title: "Chest Day" } });
    for (const t of ["Note A.", "Note B.", "Note C."]) await entry({ kind: "note", text: t, day: day(0), readAt: read });
    await entry({ text: "Workout page.", workoutId: "w1", day: day(0), readAt: read });
    const m = main(await render());
    expect(m.indexOf("Workout page.")).toBeLessThan(m.indexOf("Note A."));
    expect(m).toContain("Note B.");
    expect(m).toContain("Note C.");
    expect(m).toMatch(/Chest Day ·\u00a0\d+:\d\d\u00a0[AP]M/);
    expect(m).toMatch(/Left in your locker ·\u00a0\d+:\d\d\u00a0[AP]M/);
    expect(m).toContain(">Send this note</h2>");
    expect(m).toContain(">Send this page</h2>");
    // Every note opens on its own page.
    expect(m.match(/<a class="sub" href="\/entries\/[0-9a-f-]{36}">/g)).toHaveLength(4);
  });

  it("não lidas: fita \"new\", o leitor de tela ouve \"unread\", o sino conta e lista; lidas não", async () => {
    await db.insert(workouts).values({ lifterId, id: "w1", startTime: new Date(), data: bare });
    await entry({ kind: "note", text: "Fresh one. And more.", day: day(0) });
    await entry({ text: "Fresh page.", day: day(1) });
    await entry({ text: "Old news.", day: day(2), readAt: read });
    const html = await render();
    const m = main(html);
    expect(m.match(/<span class="new" aria-hidden="true">new<\/span>/g)).toHaveLength(2);
    expect(m.match(/data-unread=""/g)).toHaveLength(2);
    expect(m.match(/<span class="sr-only">, unread<\/span>/g)).toHaveLength(2);
    expect(html).toMatch(/<button[^>]*aria-label="Notifications, 2 unread"/);
    const bell = html.slice(html.indexOf("New on your board"), html.indexOf("Mark all as read") + 20);
    expect(bell).toContain('aria-label="2 unread"');
    expect(bell).toContain("Fresh one.</span>"); // the first sentence only
    expect(bell).not.toContain("And more.");
    expect(bell).toContain("Mark all as read");

    await db.update(entries).set({ readAt: read }).where(eq(entries.lifterId, lifterId));
    const after = await render();
    expect(after).toMatch(/<button[^>]*aria-label="Notifications"/);
    expect(after).toContain("Nothing new. The gym is quiet.");
    expect(main(after)).not.toContain('class="new"');
  });

  it("o menu: textos, Get a note now, dados, Privacy, Erase e Disconnect; sem a linha de recados", async () => {
    const html = await render();
    const menu = html.slice(html.indexOf('>Your locker</h2>'));
    for (const t of ["Let your gym text you", 'role="switch"', "Get a note now", "Connected to Hevy as jane_lifts", 'href="/privacy"', "Erase my data", "Disconnect &amp; delete everything", "Works with Hevy"])
      expect(menu).toContain(t);
    expect(menu.indexOf("Get a note now")).toBeGreaterThan(menu.indexOf("Let your gym text you"));
    // The live status sits next to the button, not inside it: the button's name doesn't change with it.
    expect(menu).toMatch(/<\/svg><\/button><p class="row-sub row-status" role="status" id="[^"]+"><\/p>/);
    expect(html).not.toContain("Notes left for you");
    expect(html).not.toContain("/notes");
    expect(main(html)).not.toContain("Get a note now");
  });

  it("página do webhook ainda sendo escrita: a home confere até ela chegar e mostra o dia escrevendo; escrita, para", async () => {
    const polls = async () => !!findType(await tree(), DiaryPoll);
    const workoutId = `pagetest-${randomBytes(4).toString("hex")}`;
    await db.insert(workouts).values({ lifterId, id: workoutId, startTime: new Date(), data: bare });
    await entry({ text: "Older page.", day: day(1), readAt: read });
    expect(await polls()).toBe(false);
    await db.insert(webhookDeliveries).values({ workoutId, lifterId });
    expect(await polls()).toBe(true);
    expect(main(await render())).toContain("Today: still being written");
    await db.update(webhookDeliveries).set({ lifterId: null }).where(eq(webhookDeliveries.workoutId, workoutId));
    expect(await polls()).toBe(false);
    await db.delete(webhookDeliveries).where(eq(webhookDeliveries.workoutId, workoutId));
  });

  it("mais dias com nota do que cabem: Earlier days", async () => {
    await db.insert(workouts).values({ lifterId, id: "w1", startTime: new Date(), data: bare });
    for (let i = 0; i <= FEED_DAYS; i++) await entry({ day: day(i), readAt: read });
    const m = main(await render());
    expect(m.match(/<section class="day"/g)).toHaveLength(FEED_DAYS);
    expect(m).toContain(`href="/?days=${2 * FEED_DAYS}"`);
    expect(main(await render({ days: String(2 * FEED_DAYS) }))).not.toContain("Earlier days");
  });

  it("sem treino: a piada do armário e o que fazer", async () => {
    const m = main(await render());
    expect(m).toContain("workouts. I&#x27;ve kept your locker clean for nothing.");
    expect(m).toContain("Your first page lands here the same day.");
  });

  it("QA 60: sem treino, um recado escondido pelo estado vazio não conta no sino nem aponta para um #id fora da tela", async () => {
    await entry({ kind: "note", text: "Hidden note.", day: day(0) });
    const html = await render();
    expect(main(html)).toContain("Your first page lands here the same day.");
    expect(html).toMatch(/<button[^>]*aria-label="Notifications"/);
    expect(html).not.toContain("unread");
    expect(html).not.toContain("Hidden note.");
  });
});

describe("primeiro login", () => {
  const firstLogin = () => db.update(lifters).set({ diaryReadyAt: null }).where(eq(lifters.id, lifterId));
  const today = () => dayKey(new Date(), "UTC");

  it("nada escrito: The Locker escreve à mão, sozinha; a visita reserva a escrita", async () => {
    await firstLogin();
    await db.insert(workouts).values({ lifterId, id: "w1", startTime: new Date(Date.now() - 86_400_000), data: bare });
    const m = main(await render());
    expect(m).toContain('class="locker-load"');
    expect(m).toContain("Your gym is reading your logbook.");
    expect(m).toMatch(/<span class="ch" style="--d:0ms">R<\/span>/);
    expect(m).not.toContain('class="day');
    expect((await db.select().from(lifters).where(eq(lifters.id, lifterId)))[0].diaryStartedAt).not.toBeNull();
  });

  it("hoje pronto: Today e um contorno tracejado por dia que falta, o primeiro escrevendo", async () => {
    await firstLogin();
    await db.insert(workouts).values([
      { lifterId, id: "w1", startTime: new Date(Date.now() - 86_400_000), data: bare },
      { lifterId, id: "w2", startTime: new Date(Date.now() - 3 * 86_400_000), data: bare },
    ]);
    await entry({ kind: "note", day: today(), text: "Welcome." });
    const m = main(await render());
    expect(m).toContain(">Today<svg");
    expect(m).toContain("Welcome.");
    expect(m.match(/class="ph"/g)).toHaveLength(2);
    expect(m).toContain(": still being written");
    // The active one is handwritten, letter by letter (aria-hidden; the aria-label says it).
    expect(m).toMatch(/<span class="hand" aria-hidden="true"><span class="write"/);
    expect(m).toContain("Waiting for the pen.");
  });

  it("passou do tempo: cada dia que falta pede Try again (?retry), sem recomeçar sozinho", async () => {
    await db.update(lifters).set({ diaryReadyAt: null, diaryStartedAt: new Date(Date.now() - 10 * 60_000) }).where(eq(lifters.id, lifterId));
    await db.insert(workouts).values({ lifterId, id: "w1", startTime: new Date(Date.now() - 86_400_000), data: bare });
    await entry({ kind: "note", day: today(), text: "Welcome." });
    const m = main(await render());
    expect(m).toContain("Dropped the pen on");
    const yesterday = dayKey(new Date(Date.now() - 86_400_000), "UTC");
    expect(m).toContain(`href="/?retry=${yesterday}"`);
    const started = (await db.select().from(lifters).where(eq(lifters.id, lifterId)))[0].diaryStartedAt!;
    expect(Date.now() - started.getTime()).toBeGreaterThan(5 * 60_000);
    await render({ retry: yesterday });
    expect(Date.now() - (await db.select().from(lifters).where(eq(lifters.id, lifterId)))[0].diaryStartedAt!.getTime()).toBeLessThan(60_000);
  });

  it("um dia falhou e o diário ficou pronto: só ele fica, com Try again; o Try again tenta de novo e limpa a URL", async () => {
    const [ok, bad] = [`pagetest-${randomBytes(4).toString("hex")}`, `pagetest-${randomBytes(4).toString("hex")}`];
    const badDay = dayKey(new Date(Date.now() - 3 * 86_400_000), "UTC");
    await db.update(lifters).set({ diaryReadyAt: new Date(Date.now() - 60 * 60_000) }).where(eq(lifters.id, lifterId));
    await db.insert(workouts).values([
      { lifterId, id: ok, startTime: new Date(Date.now() - 86_400_000), data: bare },
      { lifterId, id: bad, startTime: new Date(Date.now() - 3 * 86_400_000), data: bare },
    ]);
    await entry({ text: "Written page.", workoutId: ok, day: dayKey(new Date(Date.now() - 86_400_000), "UTC") });
    await db.insert(webhookDeliveries).values({ workoutId: bad, lifterId, failedAt: new Date() });
    const m = main(await render());
    expect(m).toContain("Written page.");
    expect(m.match(/class="ph"/g)).toHaveLength(1);
    expect(m).toContain("Dropped the pen on");
    expect(m).toContain(`href="/?retry=${badDay}"`);

    await expect(render({ retry: badDay })).rejects.toThrow("NEXT_REDIRECT");
    expect((await db.select().from(webhookDeliveries).where(eq(webhookDeliveries.workoutId, bad)))[0]).toMatchObject({ failedAt: null, attempts: 2 });
    expect(main(await render())).toContain(": still being written");
  });

  it("o fim é anunciado: o anunciador continua uns segundos depois do diário pronto, com done", async () => {
    await db.insert(workouts).values({ lifterId, id: "w1", startTime: new Date(Date.now() - 86_400_000), data: bare });
    await db.update(lifters).set({ diaryReadyAt: new Date(Date.now() - 5_000) }).where(eq(lifters.id, lifterId));
    expect(findType(await tree(), DiaryAnnouncer)?.props.done).toBe(true);
    await db.update(lifters).set({ diaryReadyAt: new Date(Date.now() - 5 * 60_000) }).where(eq(lifters.id, lifterId));
    expect(findType(await tree(), DiaryAnnouncer)).toBeUndefined();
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
