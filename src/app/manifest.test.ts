import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import manifest from "./manifest";

// Width and height live in the PNG IHDR chunk, bytes 16-23.
const pngSize = (src: string) => {
  const buf = readFileSync(path.join(__dirname, "../../public", src));
  return `${buf.readUInt32BE(16)}x${buf.readUInt32BE(20)}`;
};

describe("manifest", () => {
  it("points every icon at a PNG in public/ with the declared size", () => {
    const icons = manifest().icons ?? [];
    expect(icons.some((i) => i.purpose === "maskable" && i.sizes === "512x512")).toBe(true);
    for (const icon of icons) expect(pngSize(icon.src)).toBe(icon.sizes);
  });
});
