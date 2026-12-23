import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import NotFound from "./not-found";

it("not-found: o Locker fala da prateleira e o link volta ao início", () => {
  const html = renderToStaticMarkup(<NotFound />);
  expect(html).toContain("<h1>Not here</h1>");
  expect(html).toContain("Nothing on this shelf. I checked every one. Twice.");
  expect(html).toMatch(/<a [^>]*href="\/"[^>]*>Back to the start<\/a>/);
});
