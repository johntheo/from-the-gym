import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { AttachToHevy } from "./attach-to-hevy";

it("desligado: fica no Tab (aria-disabled, não disabled) e o motivo é a descrição do botão", () => {
  const html = renderToStaticMarkup(<AttachToHevy entryId="e1" off="No Hevy workout on this day." />);
  const button = /<button[^>]*>/.exec(html)![0];
  expect(button).toContain('aria-disabled="true"');
  expect(button).not.toMatch(/\sdisabled=/);
  const describedBy = /aria-describedby="([^"]+)"/.exec(button)![1];
  expect(html).toContain(`id="${describedBy}"`);
  expect(new RegExp(`<p[^>]*id="${describedBy}"[^>]*>No Hevy workout on this day.</p>`).test(html)).toBe(true);
});

it("ligado: sem aria-disabled", () => {
  const html = renderToStaticMarkup(<AttachToHevy entryId="e1" off={null} />);
  expect(/<button[^>]*>/.exec(html)![0]).not.toContain("aria-disabled");
});
