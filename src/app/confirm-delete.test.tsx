import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ConfirmDelete } from "./confirm-delete";

const html = renderToStaticMarkup(
  <ConfirmDelete action="/erase" label="Erase my data" warning="It can't be undone." confirm="Yes, erase my data" />,
);

describe("ConfirmDelete", () => {
  it("starts closed: the first press only reveals the warning", () => {
    expect(html).toMatch(/^<details class="confirm" name="danger"><summary class="danger"><span class="if-closed">Erase my data<\/span><span class="if-open">Cancel<\/span><\/summary>/);
    expect(html).not.toMatch(/<details[^>]* open/);
  });

  it("keeps the POST button inside the confirmation step", () => {
    const body = html.slice(html.indexOf("</summary>"));
    expect(body).toContain('<form action="/erase" method="post"><button type="submit" class="danger">Yes, erase my data</button></form>');
    expect(body.indexOf("It can&#x27;t be undone.")).toBeLessThan(body.indexOf("<form"));
    expect(html.indexOf("<form")).toBeGreaterThan(html.indexOf("</summary>"));
  });

  it("is a disclosure, not a window.confirm", () => {
    expect(html).not.toMatch(/confirm\(|onclick/i);
  });
});
