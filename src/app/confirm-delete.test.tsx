import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { closeOnEscape, ConfirmDelete } from "./confirm-delete";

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

describe("Esc", () => {
  const details = (open: boolean) => {
    const summary = { focused: false, focus() { this.focused = true; } };
    return { open, summary, querySelector: () => summary };
  };
  it("fecha a confirmação aberta e devolve o foco ao summary; o Esc não fecha também o menu em volta", () => {
    const d = details(true);
    const e = { key: "Escape", currentTarget: d, prevented: false, preventDefault() { this.prevented = true; } };
    closeOnEscape(e as never);
    expect(d.open).toBe(false);
    expect(d.summary.focused).toBe(true);
    expect(e.prevented).toBe(true);
  });
  it("outras teclas, ou fechada, não mexem", () => {
    const d = details(true);
    closeOnEscape({ key: "Enter", currentTarget: d } as never);
    expect(d.open).toBe(true);
    const closed = details(false);
    closeOnEscape({ key: "Escape", currentTarget: closed } as never);
    expect(closed.summary.focused).toBe(false);
  });
});
