import { expect, it, vi } from "vitest";
import { Revalidate } from "./revalidate";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
// Each call is one mount (or one reveal by the router's <Activity>): run the effect right away.
vi.mock("react", async (orig) => ({ ...(await orig<typeof import("react")>()), useEffect: (fn: () => void) => fn() }));

it("a render seen for the first time doesn't refresh; showing it again refreshes in the background", () => {
  Revalidate({ stamp: "first" });
  expect(refresh).not.toHaveBeenCalled();
  Revalidate({ stamp: "first" }); // back to the page, served from the client cache
  expect(refresh).toHaveBeenCalledOnce();
  Revalidate({ stamp: "fresh" }); // the refreshed render arrives: no loop
  expect(refresh).toHaveBeenCalledOnce();
});
