import { createECDH, randomBytes } from "node:crypto";
import { and, eq, like } from "drizzle-orm";
import { afterAll, describe, expect, it, vi } from "vitest";
import { generateRequestDetails, generateVAPIDKeys } from "web-push";
import { db } from "@/db";
import { entries, exerciseTemplates, lifters, pushSubscriptions, workouts } from "@/db/schema";
import { benchBro } from "@/facts/personas/bench-bro";
import { dayKey } from "@/lib/days";
import { NOTE_MAX_CHARS } from "@/writer/writer";
import { checkSubscription, runRecados, sendRecado, webPush, type Push } from "./recados";

const DAY = 86_400_000;
// Meio-dia UTC de hoje: fora do silêncio das 22h às 8h no fuso "UTC".
const noon = new Date(new Date().toISOString().slice(0, 10) + "T12:00:00Z");
let n = 0;

async function lifter({ daysAgo, subscribed = true, timeZone = "UTC", tokenFailedAt }: { daysAgo: number[]; subscribed?: boolean; timeZone?: string; tokenFailedAt?: Date }) {
  const [{ id }] = await db
    .insert(lifters)
    .values({ hevyUserId: `recadotest-${Date.now()}-${n++}`, username: "r", accessToken: "x", refreshToken: "x", accessTokenExpiresAt: new Date(), tokenFailedAt })
    .returning({ id: lifters.id });
  // Bench Bro's workouts, moved to the given days.
  const ws = daysAgo.map((d, i) => ({ ...benchBro.workouts[i], start_time: new Date(noon.getTime() - d * DAY).toISOString() }));
  if (ws.length) await db.insert(workouts).values(ws.map((w) => ({ lifterId: id, id: w.id, startTime: new Date(w.start_time), data: w })));
  await db.insert(exerciseTemplates).values(benchBro.templates.map((t) => ({ lifterId: id, id: t.id, data: t })));
  const endpoint = `https://fcm.googleapis.com/fcm/send/${id}`;
  if (subscribed) await db.insert(pushSubscriptions).values({ lifterId: id, endpoint, p256dh: "p", auth: "a", timeZone });
  return { id, endpoint };
}

const subsOf = (lifterId: string) => db.select().from(pushSubscriptions).where(eq(pushSubscriptions.lifterId, lifterId));
const notes = (lifterId: string) => db.select().from(entries).where(and(eq(entries.lifterId, lifterId), eq(entries.kind, "note")));

afterAll(async () => {
  await db.delete(lifters).where(like(lifters.hevyUserId, "recadotest-%"));
});

describe("assinatura do navegador", () => {
  const sub = { endpoint: "https://web.push.apple.com/abc", keys: { p256dh: "p", auth: "a" } };
  it("aceita só serviços de push conhecidos, com chaves e fuso válidos", () => {
    expect(checkSubscription(sub, "America/Sao_Paulo")).toBeNull();
    expect(checkSubscription({ ...sub, endpoint: "https://wns2-par02p.notify.windows.com/w/?token=x" }, "UTC")).toBeNull();
    expect(checkSubscription({ ...sub, endpoint: "http://web.push.apple.com/abc" }, "UTC")).toMatch(/push service/);
    expect(checkSubscription({ ...sub, endpoint: "https://169.254.169.254/latest" }, "UTC")).toMatch(/push service/);
    expect(checkSubscription({ ...sub, endpoint: "https://web.push.apple.com.evil.io/x" }, "UTC")).toMatch(/push service/);
    expect(checkSubscription({ endpoint: sub.endpoint }, "UTC")).toMatch(/keys/);
    for (const zone of ["Mars/Olympus", "", " UTC", undefined, null]) expect(checkSubscription(sub, zone)).toMatch(/time zone/);
    expect(checkSubscription(null, "UTC")).toMatch(/endpoint/);
  });
});

describe("job diário", () => {
  it("sumiu: manda 1 recado, guarda na caixa e não repete no mesmo dia", async () => {
    const gone = await lifter({ daysAgo: [10, 12, 14, 16] }); // treina a cada 2 dias, sumiu há 10
    const quiet = await lifter({ daysAgo: [1, 3, 5, 7] }); // em dia, e quarta-feira não é hábito
    const unsubscribed = await lifter({ daysAgo: [10, 12, 14, 16], subscribed: false });
    const push = vi.fn<Push>(async () => 201);

    const lifterIds = [gone.id, quiet.id, unsubscribed.id];
    await runRecados(noon, { llm: null, push, lifterIds });
    const mine = push.mock.calls.filter(([s]) => s.endpoint === gone.endpoint);
    expect(mine).toHaveLength(1);
    const [, payload] = mine[0];
    expect(payload.body.length).toBeLessThanOrEqual(NOTE_MAX_CHARS);
    expect(payload.title).toMatch(/\w/);
    const [saved] = await notes(gone.id);
    // The tap opens the diary on this note.
    expect(payload.url).toBe(`/#${saved.id}`);
    expect(saved).toMatchObject({ text: payload.body, readAt: null, day: noon.toISOString().slice(0, 10) });
    expect(await notes(quiet.id)).toHaveLength(0);
    expect(await notes(unsubscribed.id)).toHaveLength(0);

    await runRecados(new Date(noon.getTime() + 3600_000), { llm: null, push, lifterIds });
    expect(push.mock.calls.filter(([s]) => s.endpoint === gone.endpoint)).toHaveLength(1);
    expect(await notes(gone.id)).toHaveLength(1);
  });

  it("token recusado pela Hevy: nenhum recado", async () => {
    const refused = await lifter({ daysAgo: [10, 12, 14, 16], tokenFailedAt: new Date() });
    const push = vi.fn<Push>(async () => 201);
    expect(await runRecados(noon, { llm: null, push, lifterIds: [refused.id] })).toEqual({ lifters: 0, sent: 0 });
    expect(push).not.toHaveBeenCalled();
  });

  it("o recado de demonstração não gasta o limite do dia", async () => {
    const gone = await lifter({ daysAgo: [10, 12, 14, 16] });
    const push = vi.fn<Push>(async () => 201);
    await sendRecado(gone.id, "demo", { llm: null, push });
    expect(await runRecados(noon, { llm: null, push, lifterIds: [gone.id] })).toEqual({ lifters: 1, sent: 1 });
    expect((await notes(gone.id)).map((r) => r.demo).sort()).toEqual([false, true]);
  });

  it("nada das 22h às 8h", async () => {
    const gone = await lifter({ daysAgo: [10, 12, 14, 16] });
    const push = vi.fn<Push>(async () => 201);
    await runRecados(new Date(noon.getTime() - 5 * 3600_000), { llm: null, push, lifterIds: [gone.id] }); // 7h UTC
    expect(await notes(gone.id)).toHaveLength(0);
  });

  it("um fuso inválido no banco pula só aquele lifter (QA 35)", async () => {
    const gone = await lifter({ daysAgo: [10, 12, 14, 16] });
    // Mais recente: vem antes no loop. Só entra por fora da rota (ou se o ICU do servidor mudar).
    const mars = await lifter({ daysAgo: [10, 12, 14, 16], timeZone: "Mars/Olympus" });
    const push = vi.fn<Push>(async () => 201);
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await runRecados(noon, { llm: null, push, lifterIds: [mars.id, gone.id] })).toEqual({ lifters: 2, sent: 1 });
    expect(await notes(gone.id)).toHaveLength(1);
    expect(await notes(mars.id)).toHaveLength(0);
    vi.restoreAllMocks();
  });
});

describe("job diário: só os lifters pedidos e um recado por dia entre os 3 crons", () => {
  it("não toca em lifter fora do filtro", async () => {
    const mine = await lifter({ daysAgo: [10, 12, 14, 16] });
    const other = await lifter({ daysAgo: [10, 12, 14, 16] });
    const push = vi.fn<Push>(async () => 201);
    expect(await runRecados(noon, { llm: null, push, lifterIds: [mine.id] })).toEqual({ lifters: 1, sent: 1 });
    expect(await notes(mine.id)).toHaveLength(1);
    expect(await notes(other.id)).toHaveLength(0);
  });

  it("Tóquio recebe no cron das 01:00 UTC (10h lá) e não de novo às 09:00 e 17:00", async () => {
    const tokyo = await lifter({ daysAgo: [10, 12, 14, 16], timeZone: "Asia/Tokyo" });
    const push = vi.fn<Push>(async () => 201);
    // The recado is saved at the real now(): the crons run on today in Tokyo, or after 15:00 UTC (already tomorrow there) the second one sends again.
    const day = Date.parse(`${dayKey(new Date(), "Asia/Tokyo")}T00:00:00Z`); // 01:00 and 09:00 UTC of this date: 10h and 18h of Tokyo's today
    for (const h of [1, 9, 17]) await runRecados(new Date(day + h * 3600_000), { llm: null, push, lifterIds: [tokyo.id] });
    expect(push).toHaveBeenCalledOnce();
    expect(await notes(tokyo.id)).toHaveLength(1);
  });
});

describe("recado agora (demo)", () => {
  it("manda mesmo sem gatilho e esquece a assinatura que o navegador largou (410)", async () => {
    const me = await lifter({ daysAgo: [1, 3, 5, 7] });
    const push = vi.fn<Push>(async () => 410);
    const recado = await sendRecado(me.id, "demo", { llm: null, push });
    expect(recado?.kind).toBe("note");
    expect(push).toHaveBeenCalledOnce();
    expect(await notes(me.id)).toHaveLength(1);
    expect(await db.select().from(pushSubscriptions).where(eq(pushSubscriptions.lifterId, me.id))).toHaveLength(0);
  });

  it("no máximo 3 notas no dia: a 4ª não é escrita", async () => {
    const me = await lifter({ daysAgo: [1, 3, 5, 7] });
    for (let i = 0; i < 3; i++) expect(await sendRecado(me.id, "demo", { llm: null, push: vi.fn<Push>(async () => 201) })).not.toBeNull();
    const push = vi.fn<Push>(async () => 201);
    expect(await sendRecado(me.id, "demo", { llm: null, push })).toBeNull();
    expect(push).not.toHaveBeenCalled();
    expect(await notes(me.id)).toHaveLength(3);
  });

  it("erro que não é 404/410 conta falha; apaga depois de 3 seguidas e diz quantos chegaram", async () => {
    const me = await lifter({ daysAgo: [1, 3, 5, 7] });
    // Five recados in one day: clear the day's notes so the daily limit doesn't stop them.
    const fail = vi.fn<Push>(async () => {
      await db.delete(entries).where(eq(entries.lifterId, me.id));
      return 403;
    });
    expect((await sendRecado(me.id, "demo", { llm: null, push: fail }))?.pushed).toBe(0);
    expect(await subsOf(me.id)).toMatchObject([{ failures: 1 }]);
    expect((await sendRecado(me.id, "demo", { llm: null, push: vi.fn<Push>(async () => 201) }))?.pushed).toBe(1);
    expect(await subsOf(me.id)).toMatchObject([{ failures: 0 }]); // um sucesso zera
    const boom = vi.fn<Push>(async () => {
      await db.delete(entries).where(eq(entries.lifterId, me.id));
      throw new Error("p256dh inválido");
    });
    for (let i = 0; i < 2; i++) await sendRecado(me.id, "demo", { llm: null, push: fail });
    expect(await subsOf(me.id)).toHaveLength(1);
    await sendRecado(me.id, "demo", { llm: null, push: boom });
    expect(await subsOf(me.id)).toHaveLength(0);
  });

  it("sem as chaves VAPID (status 0) não conta falha", async () => {
    const me = await lifter({ daysAgo: [1, 3, 5, 7] });
    expect((await sendRecado(me.id, "demo", { llm: null, push: vi.fn<Push>(async () => 0) }))?.pushed).toBe(0);
    expect(await subsOf(me.id)).toMatchObject([{ failures: 0 }]);
  });

  it("sem fato no histórico, não escreve nada", async () => {
    const empty = await lifter({ daysAgo: [] });
    expect(await sendRecado(empty.id, "demo", { llm: null, push: vi.fn() })).toBeNull();
  });
});

describe("Web Push", () => {
  const browser = createECDH("prime256v1");
  const sub = { endpoint: "https://fcm.googleapis.com/fcm/send/abc", keys: { p256dh: browser.generateKeys().toString("base64url"), auth: randomBytes(16).toString("base64url") } };

  it("as chaves VAPID e a assinatura do navegador geram um push criptografado e assinado", () => {
    const vapid = generateVAPIDKeys();
    const req = generateRequestDetails(sub, "{}", { vapidDetails: { subject: "mailto:test@example.com", ...vapid } });
    expect(req.headers["Content-Encoding"]).toBe("aes128gcm");
    expect(String(req.headers.Authorization)).toMatch(/^vapid t=.+, k=/);
  });

  it("sem as chaves no env não manda nada", async () => {
    vi.stubEnv("VAPID_PRIVATE_KEY", "");
    try {
      expect(await webPush(sub, { title: "x", body: "y", url: "/notes" })).toBe(0);
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
