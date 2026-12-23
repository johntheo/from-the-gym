import { expect, it, vi } from "vitest";
import { Revalidate } from "./revalidate";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
// Each call is one mount (or one reveal by the router's <Activity>): run the effect right away.
vi.mock("react", async (orig) => ({ ...(await orig<typeof import("react")>()), useEffect: (fn: () => void) => fn(), useLayoutEffect: (fn: () => void) => fn() }));
const classes = new Set<string>();
vi.stubGlobal("document", {
  cookie: "tz=UTC; ftg_v=a",
  documentElement: { dataset: {}, classList: { toggle: (c: string, on: boolean) => (on ? classes.add(c) : classes.delete(c)), remove: (c: string) => classes.delete(c) } },
});

it("a render seen for the first time doesn't refresh; showing it again refreshes in the background", () => {
  Revalidate({ stamp: "first", version: "a" });
  expect(refresh).not.toHaveBeenCalled();
  Revalidate({ stamp: "first", version: "a" }); // back to the page, served from the client cache
  expect(refresh).toHaveBeenCalledOnce();
  Revalidate({ stamp: "fresh", version: "a" }); // the refreshed render arrives: no loop
  expect(refresh).toHaveBeenCalledOnce();
});

it("QA 50: a page from before an erase or disconnect (ftg_v changed) is hidden and refreshed, then shows again", () => {
  refresh.mockClear();
  Revalidate({ stamp: "old", version: "before-erase" });
  expect(classes.has("stale")).toBe(true);
  expect(refresh).toHaveBeenCalledOnce();
  Revalidate({ stamp: "new", version: "a" }); // the fresh render
  expect(classes.has("stale")).toBe(false);
});

it("QA 50: Back to the home after an erase in another tab hides it on popstate, before the cached page paints", async () => {
  const { STALE_SCRIPT } = await import("@/lib/session");
  let onPop = () => {};
  const html = { dataset: { v: "a" } as Record<string, string>, classList: { add: (c: string) => classes.add(c) } };
  const run = (cookie: string, pathname: string) => {
    classes.clear();
    new Function("addEventListener", "document", "location", STALE_SCRIPT)((_: string, fn: () => void) => (onPop = fn), { cookie, documentElement: html }, { pathname });
    onPop();
    return classes.has("stale");
  };
  expect(run("tz=UTC; ftg_v=a", "/")).toBe(false); // same data
  expect(run("tz=UTC; ftg_v=b", "/")).toBe(true); // erased in another tab
  expect(run("tz=UTC; ftg_v=b", "/privacy")).toBe(false); // only the home has <Revalidate> to show it again
  html.dataset = {};
  expect(run("ftg_v=b", "/")).toBe(false); // no home rendered in this tab yet
});
