import { expect, it, vi } from "vitest";
import { zoneCheckScript } from "./zone";

/** Runs the inline script with a browser in `browserZone`; returns whether it reloaded. */
function run(rendered: string, browserZone: string, storage = new Map<string, string>()) {
  const reload = vi.fn();
  const style: Record<string, string> = {};
  const Intl = { DateTimeFormat: () => ({ resolvedOptions: () => ({ timeZone: browserZone }) }) };
  const sessionStorage = { getItem: (k: string) => storage.get(k) ?? null, setItem: (k: string, v: string) => storage.set(k, v) };
  new Function("Intl", "sessionStorage", "document", "location", zoneCheckScript(rendered))(Intl, sessionStorage, { documentElement: { style } }, { reload });
  return { reloaded: reload.mock.calls.length > 0, hidden: style.visibility === "hidden", storage };
}

it("1ª visita em Los Angeles com a página em UTC: recarrega uma vez, escondida", () => {
  const first = run("UTC", "America/Los_Angeles");
  expect(first).toMatchObject({ reloaded: true, hidden: true });
  // Cookie bloqueado: a página volta em UTC, e não recarrega de novo nesta aba.
  expect(run("UTC", "America/Los_Angeles", first.storage)).toMatchObject({ reloaded: false, hidden: false });
});

it("página já no fuso do navegador: nada", () => {
  expect(run("America/Los_Angeles", "America/Los_Angeles").reloaded).toBe(false);
});
