import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { Analytics, cleanEvent } from "./analytics";

const seen = vi.hoisted(() => [] as Record<string, unknown>[]);
vi.mock("next/navigation", () => ({ usePathname: () => "/entries/x" }));
vi.mock("@vercel/analytics/react", () => ({ Analytics: (props: Record<string, unknown>) => (seen.push(props), null) }));

it("no 404 de /entries/x (sem params) o route (dp) e o path do pageview também viram /entries/[id]", () => {
  renderToStaticMarkup(createElement(Analytics));
  expect(seen.at(-1)).toMatchObject({ route: "/entries/[id]", path: "/entries/[id]" });
});

it("tira a query e troca o id da entrada por [id]", () => {
  const url = (u: string) => cleanEvent({ type: "pageview", url: u }).url;
  expect(url("https://fromthegym.xyz/entries/3f2b1c9e-1d2a-4b5c-8d9e-0a1b2c3d4e5f")).toBe("https://fromthegym.xyz/entries/[id]");
  expect(url("https://fromthegym.xyz/entries/abc/card/9x16?x=1")).toBe("https://fromthegym.xyz/entries/[id]/card/9x16");
  expect(url("https://fromthegym.xyz/?days=60&retry=1")).toBe("https://fromthegym.xyz/");
  expect(url("https://fromthegym.xyz/?error=state")).toBe("https://fromthegym.xyz/");
  expect(url("https://fromthegym.xyz/?erased=1#x")).toBe("https://fromthegym.xyz/");
  expect(cleanEvent({ type: "event", url: "https://fromthegym.xyz/example?a=b" })).toEqual({ type: "event", url: "https://fromthegym.xyz/example" });
});
