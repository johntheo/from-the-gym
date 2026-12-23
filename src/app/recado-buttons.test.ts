import { afterEach, expect, it, vi } from "vitest";

vi.stubEnv("NEXT_PUBLIC_VAPID_PUBLIC_KEY", "BKey");
const { detect, sharedDetect } = await import("./recado-buttons");

afterEach(() => vi.unstubAllGlobals());

/** A browser with push, holding `sub`, and a server that answers `state` for it. */
function browser(state: string | null) {
  const unsubscribe = vi.fn(async () => true);
  const sub = state === null ? null : { endpoint: "https://fcm.googleapis.com/fcm/send/x", unsubscribe };
  vi.stubGlobal("navigator", { serviceWorker: { register: async () => ({ pushManager: { getSubscription: async () => sub } }) }, userAgent: "" });
  vi.stubGlobal("window", { PushManager: class {} });
  vi.stubGlobal("Notification", { permission: "granted" });
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ state })));
  return unsubscribe;
}

it("servidor ainda manda: on (Stop the texts)", async () => {
  browser("on");
  expect(await detect()).toBe("on");
});

it("servidor desistiu (404/410 ou Erase): expired (diz que perdeu o número, o switch liga de novo) e larga a assinatura velha", async () => {
  const unsubscribe = browser("off");
  expect(await detect()).toBe("expired");
  expect(unsubscribe).toHaveBeenCalledOnce();
});

it("assinatura de outro lifter neste navegador: off, sem derrubar a dele", async () => {
  const unsubscribe = browser("other");
  expect(await detect()).toBe("off");
  expect(unsubscribe).not.toHaveBeenCalled();
});

it("sem resposta do servidor: confia no navegador", async () => {
  browser("on");
  vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new Error("offline"))));
  expect(await detect()).toBe("on");
});

it("os dois componentes (switch e Get a note now) dividem um detect só: um GET, um unsubscribe", async () => {
  const unsubscribe = browser("off");
  expect(await Promise.all([sharedDetect(), sharedDetect()])).toEqual(["expired", "expired"]);
  expect(fetch).toHaveBeenCalledOnce();
  expect(unsubscribe).toHaveBeenCalledOnce();
});
