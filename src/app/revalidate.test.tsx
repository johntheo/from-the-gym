import { expect, it, vi } from "vitest";
import { Revalidate } from "./revalidate";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
// Each call is one mount (or one reveal by the router's <Activity>): run the effect right away.
vi.mock("react", async (orig) => ({ ...(await orig<typeof import("react")>()), useEffect: (fn: () => void) => fn(), useLayoutEffect: (fn: () => void) => fn() }));
const classes = new Set<string>();
vi.stubGlobal("document", {
  cookie: "tz=UTC; ftg_v=a",
  documentElement: { classList: { toggle: (c: string, on: boolean) => (on ? classes.add(c) : classes.delete(c)), remove: (c: string) => classes.delete(c) } },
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
