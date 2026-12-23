import { afterEach, expect, it, vi } from "vitest";
import { cardFile } from "./card-actions";

afterEach(() => vi.unstubAllGlobals());

it("cache por página: a segunda abertura não renderiza o card de novo; uma falha não fica no cache", async () => {
  const fetch = vi.fn(async () => new Response(new Blob(["png"]), { status: 200 }));
  vi.stubGlobal("fetch", fetch);
  const a = await cardFile("/entries/a/card/9x16", "a.png");
  expect(await cardFile("/entries/a/card/9x16", "a.png")).toBe(a);
  expect(fetch).toHaveBeenCalledTimes(1);

  fetch.mockResolvedValueOnce(new Response("", { status: 500 }));
  await expect(cardFile("/entries/b/card/9x16", "b.png")).rejects.toThrow("card 500");
  await cardFile("/entries/b/card/9x16", "b.png");
  expect(fetch).toHaveBeenCalledTimes(3);
});
