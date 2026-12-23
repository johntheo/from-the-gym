import { readFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import manifest from "./manifest";

const file = (src: string) => readFileSync(path.join(__dirname, "../../public", src));
// Width and height live in the PNG IHDR chunk, bytes 16-23.
const pngSize = (src: string) => {
  const buf = file(src);
  return `${buf.readUInt32BE(16)}x${buf.readUInt32BE(20)}`;
};
const pixels = async (src: string) => {
  const { data, info } = await sharp(file(src)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const at = (x: number, y: number) => [...data.subarray((y * info.width + x) * 4, (y * info.width + x) * 4 + 4)];
  return { n: info.width, at };
};
const GREEN = [0x2e, 0x4a, 0x3b, 255];
const isGreen = (p: number[]) => p.every((v, i) => Math.abs(v - GREEN[i]) <= 2);

describe("manifest", () => {
  const icons = manifest().icons ?? [];

  it("points every icon at a PNG in public/ with the declared size", () => {
    expect(icons.some((i) => i.purpose === "maskable" && i.sizes === "512x512")).toBe(true);
    for (const icon of icons) expect(pngSize(icon.src)).toBe(icon.sizes);
  });

  it("keeps any and maskable on separate files", () => {
    const srcs = (purpose: string) => icons.filter((i) => i.purpose === purpose).map((i) => i.src);
    expect(srcs("any")).toHaveLength(2);
    expect(srcs("maskable").filter((s) => srcs("any").includes(s))).toEqual([]);
  });

  it.each(icons.filter((i) => i.purpose === "maskable").map((i) => i.src))(
    "%s: full-bleed green, the mark inside about 72% of the diameter",
    async (src) => {
      const { n, at } = await pixels(src);
      let farthest = 0;
      for (let y = 0; y < n; y++)
        for (let x = 0; x < n; x++)
          if (!isGreen(at(x, y))) farthest = Math.max(farthest, Math.hypot(x + 0.5 - n / 2, y + 0.5 - n / 2) / n);
      // Nothing outside the 80% safe circle (r = 0.40), with some room to spare.
      expect(farthest).toBeLessThan(0.37);
      expect(at(0, 0)).toEqual(GREEN);
    },
  );

  it.each(icons.filter((i) => i.purpose === "any").map((i) => i.src))(
    "%s: rounded green square, transparent outside it",
    async (src) => {
      const { n, at } = await pixels(src);
      for (const [x, y] of [[0, 0], [n - 1, 0], [0, n - 1], [n - 1, n - 1]]) expect(at(x, y)[3]).toBe(0);
      expect(isGreen(at(n / 2, 4))).toBe(true);
      expect(isGreen(at(4, n / 2))).toBe(true);
    },
  );

  it("apple-touch-icon is opaque (iOS paints transparency black)", async () => {
    const { n, at } = await pixels("apple-touch-icon.png");
    expect(n).toBe(180);
    expect(at(0, 0)).toEqual(GREEN);
    expect(at(n - 1, n - 1)).toEqual(GREEN);
  });
});
