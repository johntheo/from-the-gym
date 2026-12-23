import { createECDH, randomBytes } from "node:crypto";
import { and, eq, like } from "drizzle-orm";
import { afterAll, describe, expect, it, vi } from "vitest";
import { generateRequestDetails, generateVAPIDKeys } from "web-push";
import { db } from "@/db";
import { entries, exerciseTemplates, lifters, pushSubscriptions, workouts } from "@/db/schema";
import { benchBro } from "@/facts/personas/bench-bro";
import { NOTE_MAX_CHARS } from "@/writer/writer";
import { checkSubscription, runRecados, sendRecado, webPush, type Push } from "./recados";

const DAY = 86_400_000;
// Meio-dia UTC de hoje: fora do silêncio das 22h às 8h no fuso "UTC".
const noon = new Date(new Date().toISOString().slice(0, 10) + "T12:00:00Z");
let n = 0;

async function lifter({ daysAgo, subscribed = true }: { daysAgo: number[]; subscribed?: boolean }) {
  const [{ id }] = await db
    .insert(lifters)
    .values({ hevyUserId: `recadotest-${Date.now()}-${n++}`, username: "r", accessToken: "x", refreshToken: "x", accessTokenExpiresAt: new Date() })
    .returning({ id: lifters.id });
  // Bench Bro's workouts, moved to the given days.
  const ws = daysAgo.map((d, i) => ({ ...benchBro.workouts[i], start_time: new Date(noon.getTime() - d * DAY).toISOString() }));
  if (ws.length) await db.insert(workouts).values(ws.map((w) => ({ lifterId: id, id: w.id, startTime: new Date(w.start_time), data: w })));
  await db.insert(exerciseTemplates).values(benchBro.templates.map((t) => ({ lifterId: id, id: t.id, data: t })));
  const endpoint = `https://fcm.googleapis.com/fcm/send/${id}`;
  if (subscribed) await db.insert(pushSubscriptions).values({ lifterId: id, endpoint, p256dh: "p", auth: "a", timeZone: "UTC" });
  return { id, endpoint };
}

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
    expect(checkSubscription(sub, "Mars/Olympus")).toMatch(/time zone/);
    expect(checkSubscription(null, "UTC")).toMatch(/endpoint/);
  });
});

describe("job diário", () => {
  it("sumiu: manda 1 recado, guarda na caixa e não repete no mesmo dia", async () => {
    const gone = await lifter({ daysAgo: [10, 12, 14, 16] }); // treina a cada 2 dias, sumiu há 10
    const quiet = await lifter({ daysAgo: [1, 3, 5, 7] }); // em dia, e quarta-feira não é hábito
    const unsubscribed = await lifter({ daysAgo: [10, 12, 14, 16], subscribed: false });
    const push = vi.fn<Push>(async () => 201);

    await runRecados(noon, { llm: null, push });
    const mine = push.mock.calls.filter(([s]) => s.endpoint === gone.endpoint);
    expect(mine).toHaveLength(1);
    const [, payload] = mine[0];
    expect(payload.body.length).toBeLessThanOrEqual(NOTE_MAX_CHARS);
    expect(payload.title).toMatch(/\w/);
    expect(payload.url).toBe("/#notes");
    expect((await notes(gone.id)).map((r) => r.text)).toEqual([payload.body]);
    expect(await notes(quiet.id)).toHaveLength(0);
    expect(await notes(unsubscribed.id)).toHaveLength(0);

    await runRecados(new Date(noon.getTime() + 3600_000), { llm: null, push });
    expect(push.mock.calls.filter(([s]) => s.endpoint === gone.endpoint)).toHaveLength(1);
    expect(await notes(gone.id)).toHaveLength(1);
  });

  it("nada das 22h às 8h", async () => {
    const gone = await lifter({ daysAgo: [10, 12, 14, 16] });
    const push = vi.fn<Push>(async () => 201);
    await runRecados(new Date(noon.getTime() - 5 * 3600_000), { llm: null, push }); // 7h UTC
    expect(await notes(gone.id)).toHaveLength(0);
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
      expect(await webPush(sub, { title: "x", body: "y", url: "/#notes" })).toBe(0);
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
