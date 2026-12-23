import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import ErrorPage from "./error";

it("erro no servidor (ex.: banco fora): o Locker avisa e oferece tentar de novo", () => {
  const html = renderToStaticMarkup(<ErrorPage error={new Error("db down")} retry={() => {}} />);
  expect(html).toContain("The Locker");
  expect(html).toContain('role="alert"');
  expect(html).toContain("Try again");
  expect(html).not.toContain("db down"); // não vaza a mensagem interna
});

it("links do rodapé têm alvo de toque de pelo menos 44px", () => {
  const css = readFileSync(new URL("./globals.css", import.meta.url), "utf8");
  expect(css).toMatch(/footer a\s*{[^}]*min-height:\s*44px[^}]*min-width:\s*44px/);
});
