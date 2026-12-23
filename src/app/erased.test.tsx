import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";

// Sem DOM nos testes: guardamos o useEffect para rodar depois do HTML, como o navegador faz.
const effects = vi.hoisted(() => [] as (() => void)[]);
vi.mock("react", async (orig) => ({ ...(await orig<typeof import("react")>()), useEffect: (fn: () => void) => effects.push(fn) }));
const { Erased } = await import("./erased");

afterEach(() => vi.unstubAllGlobals());

it("chega com o live region vazio (para ser anunciado) e tira o ?erased=1 da URL, para o F5 não repetir", () => {
  const replaceState = vi.fn();
  vi.stubGlobal("history", { replaceState, state: null });
  vi.stubGlobal("location", { pathname: "/", search: "?erased=1" });
  expect(renderToStaticMarkup(<Erased>Wiped clean.</Erased>)).toBe('<div role="status"></div>');
  effects.forEach((fn) => fn());
  expect(replaceState).toHaveBeenCalledWith(null, "", "/");
});
