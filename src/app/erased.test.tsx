import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";

// Sem DOM nos testes: o useEffect roda na hora para vermos o que ele faz.
vi.mock("react", async (orig) => ({ ...(await orig<typeof import("react")>()), useEffect: (fn: () => void) => fn() }));
const { Erased } = await import("./erased");

afterEach(() => vi.unstubAllGlobals());

it("mostra o aviso uma vez e tira o ?erased=1 da URL, para o F5 não repetir", () => {
  const replaceState = vi.fn();
  vi.stubGlobal("history", { replaceState, state: null });
  vi.stubGlobal("location", { pathname: "/", search: "?erased=1" });
  expect(renderToStaticMarkup(<Erased />)).toContain("Your data was erased");
  expect(replaceState).toHaveBeenCalledWith(null, "", "/");
});
