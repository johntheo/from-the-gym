import { expect, it } from "vitest";
import { notesReadAt } from "./notes-read";

it("o mais recente entre cookie, ?since= e lastSeenAt; lixo é ignorado", () => {
  const seen = new Date("2026-12-20T00:00:00Z");
  expect(notesReadAt(undefined, "abc", seen)).toEqual(seen);
  // /notes?since= recarregado depois de ler: o cookie é mais novo e ganha.
  expect(notesReadAt(String(seen.getTime() + 5000), String(seen.getTime()), seen)).toEqual(new Date(seen.getTime() + 5000));
  expect(notesReadAt("-1", "", null)).toEqual(new Date(0));
});
