import { expect, it } from "vitest";
import { cleanEvent } from "./analytics";

it("tira a query e troca o id da entrada por [id]", () => {
  const url = (u: string) => cleanEvent({ type: "pageview", url: u }).url;
  expect(url("https://fromthegym.xyz/entries/3f2b1c9e-1d2a-4b5c-8d9e-0a1b2c3d4e5f")).toBe("https://fromthegym.xyz/entries/[id]");
  expect(url("https://fromthegym.xyz/entries/abc/card/9x16?x=1")).toBe("https://fromthegym.xyz/entries/[id]/card/9x16");
  expect(url("https://fromthegym.xyz/notes?since=2026-12-22T10:00:00Z")).toBe("https://fromthegym.xyz/notes");
  expect(url("https://fromthegym.xyz/?error=state")).toBe("https://fromthegym.xyz/");
  expect(url("https://fromthegym.xyz/?erased=1#x")).toBe("https://fromthegym.xyz/");
  expect(cleanEvent({ type: "event", url: "https://fromthegym.xyz/example?a=b" })).toEqual({ type: "event", url: "https://fromthegym.xyz/example" });
});
