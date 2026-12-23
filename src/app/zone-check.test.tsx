import { expect, it } from "vitest";
import { ZoneCheck } from "./zone-check";

it("confere o fuso só quando a página saiu do cookie tz (ou em UTC sem ele); o fuso do push vale sozinho", () => {
  expect(ZoneCheck({ zone: "UTC" })).not.toBeNull();
  expect(ZoneCheck({ zone: "UTC", cookie: "Not/AZone" })).not.toBeNull();
  expect(ZoneCheck({ zone: "America/Los_Angeles", cookie: "America/Los_Angeles" })).not.toBeNull();
  expect(ZoneCheck({ zone: "America/Sao_Paulo", cookie: "America/Los_Angeles" })).toBeNull();
  expect(ZoneCheck({ zone: "America/Sao_Paulo" })).toBeNull();
});
