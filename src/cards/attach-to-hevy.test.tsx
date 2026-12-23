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

it("já na Hevy (estado salvo): link para o treino no site da Hevy, que abre o app no celular", () => {
  const html = renderToStaticMarkup(<AttachToHevy entryId="e1" off="This page is already on your Hevy workout." added workoutId="b459cba5-cd6d-463c-abd6-54f8eafcadcb" />);
  expect(html).toMatch(/<a [^>]*href="https:\/\/hevy\.com\/workout\/b459cba5-cd6d-463c-abd6-54f8eafcadcb"[^>]*target="_blank"[^>]*>Open in Hevy<svg[^>]*aria-hidden.*<span class="sr-only">\(opens in a new tab\)<\/span><\/a>/);
  // The saved state is a stamp, not a dead button: the link is the only control.
  expect(html).toContain(">On your Hevy workout</p>");
  expect(html).not.toContain("<button");
});

it("desligado por outro motivo (sem treino, ou só cheio): sem link", () => {
  expect(renderToStaticMarkup(<AttachToHevy entryId="e1" off="That workout's full." workoutId="w1" />)).not.toContain("Open in Hevy");
});
