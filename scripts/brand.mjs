// Regenerates the raster brand assets in public/ from public/icon.svg.
// Run: node scripts/brand.mjs (needs network once, to fetch the Caveat font for the OG image).
import { readFile, writeFile } from "node:fs/promises";
import sharp from "sharp";
import { ImageResponse } from "next/og.js";

const pub = new URL("../public/", import.meta.url);
const svg = await readFile(new URL("icon.svg", pub));
const png = (size) => sharp(svg, { density: (72 * size) / 512 }).resize(size, size).png().toBuffer();

for (const size of [192, 512]) await writeFile(new URL(`icon-${size}.png`, pub), await png(size));
await writeFile(new URL("apple-touch-icon.png", pub), await png(180));

// favicon.ico holding a single 32px PNG (PNG-in-ICO is valid since Windows Vista and in every browser).
const ico32 = await png(32);
const header = Buffer.alloc(22);
header.writeUInt16LE(1, 2); // type: icon
header.writeUInt16LE(1, 4); // one image
header.writeUInt8(32, 6);
header.writeUInt8(32, 7);
header.writeUInt16LE(1, 10); // color planes
header.writeUInt16LE(32, 12); // bits per pixel
header.writeUInt32LE(ico32.length, 14);
header.writeUInt32LE(22, 18); // image data offset
await writeFile(new URL("favicon.ico", pub), Buffer.concat([header, ico32]));

// OG image, 1200x630: the note on the left, handwritten wordmark on the right.
const css = await (await fetch("https://fonts.googleapis.com/css2?family=Caveat:wght@700")).text();
const fontUrl = css.match(/src: url\((.+?)\) format\('(opentype|truetype)'\)/)?.[1];
if (!fontUrl) throw new Error("Caveat TTF not found in Google Fonts CSS");
const font = await (await fetch(fontUrl)).arrayBuffer();

const el = (type, style, children) => ({ type, props: { style, children } });
const og = new ImageResponse(
  el("div", { width: "100%", height: "100%", display: "flex", alignItems: "center", gap: 56, padding: "0 80px", background: "#F6F0E1", fontFamily: "Caveat", color: "#23201C" }, [
    { type: "img", props: { src: `data:image/svg+xml;base64,${svg.toString("base64")}`, width: 340, height: 340, style: { borderRadius: 48 } } },
    el("div", { display: "flex", flexDirection: "column" }, [
      el("div", { fontSize: 124, lineHeight: 1 }, "From the Gym"),
      el("div", { fontSize: 56, marginTop: 24, color: "#C8553D" }, "Your gym keeps a diary about you."),
    ]),
  ]),
  { width: 1200, height: 630, fonts: [{ name: "Caveat", data: font, weight: 700 }] },
);
await writeFile(new URL("og.png", pub), Buffer.from(await og.arrayBuffer()));
console.log("brand assets written to public/");
