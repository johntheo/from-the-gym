import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import NotFound from "./not-found";

it("not-found: o Locker fala da prateleira e o link volta ao início", () => {
  const html = renderToStaticMarkup(<NotFound />);
  expect(html).toContain("<h1>Not here</h1>");
  expect(html).toContain("Nothing on this shelf. I checked every one. Twice.");
  expect(html).toMatch(/<a [^>]*href="\/"[^>]*>Back to the start<\/a>/);
});

it("not-found: o link é um <a> simples, não <Link> (saindo do 404 reescrito, o Link fazia 2 GET / e 2 chamadas à Hevy)", () => {
  const find = (node: ReactNode): ReactElement | undefined => {
    if (!isValidElement<{ children?: ReactNode }>(node)) return Array.isArray(node) ? node.map(find).find(Boolean) : undefined;
    return node.props.children === "Back to the start" ? node : find(node.props.children);
  };
  expect(find(NotFound())?.type).toBe("a");
});
