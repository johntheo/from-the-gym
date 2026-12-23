import { randomBytes } from "node:crypto";
import { like } from "drizzle-orm";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, afterEach, beforeEach, expect, it, vi } from "vitest";
import { db } from "@/db";
import { entries, lifters } from "@/db/schema";
import { encrypt } from "@/lib/crypto";
import { signSession } from "@/lib/session";

const cookie = vi.hoisted(() => ({ value: "", read: "" }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: (name: string) => ({ value: name === "ftg_notes_read" ? cookie.read : cookie.value }) }) }));
// RecadoButtons asks for the router; there's none in a static render.
vi.mock("next/navigation", async (orig) => ({ ...(await orig<typeof import("next/navigation")>()), useRouter: () => ({ refresh() {} }) }));
const { default: NotesPage, Notes } = await import("./page");

let lifterId: string;
const note = (text: string, createdAt: Date) =>
  db.insert(entries).values({ lifterId, kind: "note", fact: "f", type: "t", character: "the-flat-bench", role: "needy", text, source: "fallback", createdAt });

beforeEach(async () => {
  vi.stubEnv("TOKEN_ENCRYPTION_KEY", randomBytes(32).toString("base64"));
  vi.stubEnv("SESSION_SECRET", "session-secret-de-teste");
  const [l] = await db
    .insert(lifters)
    .values({ hevyUserId: `notestest-${randomBytes(4).toString("hex")}`, username: "jane", accessToken: encrypt("a"), refreshToken: encrypt("r"), accessTokenExpiresAt: new Date() })
    .returning({ id: lifters.id });
  lifterId = l.id;
  cookie.value = signSession(lifterId);
  cookie.read = "";
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await db.delete(lifters).where(like(lifters.hevyUserId, "notestest-%"));
});

afterAll(async () => {
  await db.$client.end();
});

it("recados como bilhetes, mais novo primeiro, com o Get a note now e a seta de voltar", async () => {
  await note("Older one.", new Date("2026-12-19T12:00:00Z"));
  await note("Newer one.", new Date("2026-12-20T12:00:00Z"));
  const bar = renderToStaticMarkup(NotesPage({ searchParams: Promise.resolve({}) })).split("<main")[0];
  expect(bar).toContain('<h1 class="bar-title">Notes left for you</h1>');
  expect(bar).toMatch(/<a(?=[^>]*href="\/")(?=[^>]*aria-label="Back")/);
  const html = renderToStaticMarkup(await Notes({ searchParams: Promise.resolve({}) }));
  expect(html.indexOf("Newer one.")).toBeLessThan(html.indexOf("Older one."));
  expect(html).toContain("Sun, Dec 20");
  expect(html).toContain("Get a note now");
  // Recado não tem página nem card: sem Share.
  expect(html).not.toContain("Share");
});

it("· new nos recados depois de ?since= (a última visita lida pela home antes do markSeen)", async () => {
  await note("Seen one.", new Date("2026-12-19T12:00:00Z"));
  await note("Fresh one.", new Date("2026-12-21T12:00:00Z"));
  const since = String(new Date("2026-12-20T00:00:00Z").getTime());
  const html = renderToStaticMarkup(await Notes({ searchParams: Promise.resolve({ since }) }));
  expect(html.match(/· new/g)).toHaveLength(1);
  expect(html).toContain("Mon, Dec 21 · new");
});

it("sem ?since= (veio do push): usa o lastSeenAt; since inválido é ignorado", async () => {
  await db.update(lifters).set({ lastSeenAt: new Date("2026-12-20T00:00:00Z") }).where(like(lifters.hevyUserId, "notestest-%"));
  await note("Fresh one.", new Date("2026-12-21T12:00:00Z"));
  for (const since of [undefined, "abc"])
    expect(renderToStaticMarkup(await Notes({ searchParams: Promise.resolve({ since }) }))).toContain("· new");
});

it("lidos no /notes (cookie): o new some, mesmo recarregando um ?since= antigo ou vindo do push (QA 41)", async () => {
  await note("Fresh one.", new Date("2026-12-21T12:00:00Z"));
  const old = String(new Date("2026-12-20T00:00:00Z").getTime());
  const first = renderToStaticMarkup(await Notes({ searchParams: Promise.resolve({ since: old }) }));
  expect(first).toContain("· new");
  cookie.read = String(new Date("2026-12-21T12:00:00Z").getTime());
  for (const since of [old, undefined]) expect(renderToStaticMarkup(await Notes({ searchParams: Promise.resolve({ since }) }))).not.toContain("· new");
});

it("sem recados: o Locker diz que ainda não há nenhum", async () => {
  expect(renderToStaticMarkup(await Notes({ searchParams: Promise.resolve({}) }))).toContain("No notes yet");
});

it("sem sessão: volta para a home", async () => {
  cookie.value = "";
  await expect(Notes({ searchParams: Promise.resolve({}) })).rejects.toThrow("NEXT_REDIRECT");
});
