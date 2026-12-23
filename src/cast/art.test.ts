import { createElement } from "react";
import { ImageResponse } from "next/og";
import { describe, expect, it } from "vitest";
import { CAST, CAST_SVG, ROLES, characterSvg, type CharacterId } from "./art";

const SIZE = 120;
const png = async (svg: string) => {
  const img = createElement("img", {
    src: `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`,
    width: SIZE,
    height: SIZE,
  });
  const res = new ImageResponse(img, { width: SIZE, height: SIZE });
  return Buffer.from(await res.arrayBuffer());
};

describe("cast art", () => {
  it("has the cast from the spec: 16 equipment, 17 muscles, the locker, 7 days", () => {
    const count = (kind: string) => CAST.filter((c) => c.kind === kind).length;
    expect([count("equipment"), count("muscle"), count("locker"), count("day")]).toEqual([16, 17, 1, 7]);
    expect(new Set(CAST.map((c) => c.id)).size).toBe(CAST.length);
    expect(Object.keys(CAST_SVG).sort()).toEqual(CAST.map((c) => c.id).sort());
  });

  it("is deterministic and filter-free", () => {
    for (const { id } of CAST) {
      expect(characterSvg(id)).toBe(CAST_SVG[id]);
      expect(CAST_SVG[id]).not.toMatch(/<filter|<text|<image/);
    }
  });

  it("adds a different accessory per role", () => {
    const svgs = ROLES.map((r) => characterSvg("the-locker", r));
    expect(new Set([CAST_SVG["the-locker"], ...svgs]).size).toBe(ROLES.length + 1);
  });

  it("renders every character, with every role, in Satori", async () => {
    const blank = await png(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"></svg>`);
    const ids: CharacterId[] = CAST.map((c) => c.id);
    for (const id of ids)
      for (const role of [undefined, ...ROLES]) {
        const out = await png(characterSvg(id, role));
        expect(out.subarray(1, 4).toString(), `${id}/${role}`).toBe("PNG");
        expect(out.equals(blank), `${id}/${role} rendered blank`).toBe(false);
      }
  }, 120_000);
});
