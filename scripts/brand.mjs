// Builds the whole brand kit from three hand-written masters in brand/:
//   logo-mark.svg (The Talking Plate), logo-mark-small.svg (16-48 px), logo-wordmark.svg (outlined Reenie Beanie).
// Writes the composed SVGs and PNGs to brand/ and the web set to public/. See docs/brand/README.md.
// Run: pnpm brand (needs network once, to fetch Reenie Beanie and Special Elite for the Satori renders).
import { mkdir, readFile, writeFile } from "node:fs/promises";
import sharp from "sharp";
import { ImageResponse } from "next/og.js";

const C = { ink: "#1D2A4A", paper: "#F6F0E1", green: "#2E4A3B", red: "#C8321E" };
const brand = new URL("../brand/", import.meta.url);
const pub = new URL("../public/", import.meta.url);
const pngDir = new URL("png/", brand);
await mkdir(pngDir, { recursive: true });

const read = async (f) => (await readFile(new URL(f, brand), "utf8")).trim();
// The inside of a master: drop the outer <svg> tag and comments so it can be nested in a composition.
const parts = (svg) => ({
  viewBox: svg.match(/viewBox="([^"]+)"/)[1],
  body: svg.replace(/^<svg[^>]*>|<\/svg>$/g, "").replace(/<!--[\s\S]*?-->/g, "").trim(),
});
const nest = (p, x, y, w, h) => `<svg x="${x}" y="${y}" width="${w}" height="${h}" viewBox="${p.viewBox}">${p.body}</svg>`;
const svgDoc = (w, h, inner, bg = "") =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">${bg}${inner}</svg>\n`;

const markSvg = await read("logo-mark.svg");
const smallSvg = await read("logo-mark-small.svg");
const wordSvg = await read("logo-wordmark.svg");
const mark = parts(markSvg);
const word = parts(wordSvg);
const [, , ww, wh] = word.viewBox.split(" ").map(Number);

// Lockups. The plate spans x 13-88 and y 10-91 of the mark's 100-unit box, so the horizontal one starts at x=10.
const H = { w: 108 + ww * 0.62, wordH: wh * 0.62 };
const lockups = {
  "logo-lockup-horizontal": (wd) => [10, 4, H.w - 10, 92, nest(mark, 0, 0, 100, 100) + nest(wd, 96, 50 - H.wordH / 2 + 4, ww * 0.62, H.wordH)],
  "logo-lockup-stacked": (wd) => [0, 0, ww * 0.5, 160, nest(mark, (ww * 0.5) / 2 - 50, 0, 100, 100) + nest(wd, 0, 108, ww * 0.5, wh * 0.5)],
};
// On the locker green the wordmark turns paper; the mark keeps its own paper fill.
const lockupSvg = (name, recolor = (s) => s, wd = word) => {
  const [x, y, w, h, inner] = lockups[name](wd);
  return recolor(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x} ${y} ${w} ${h}">${inner}</svg>\n`);
};
const wordOnDark = { ...word, body: word.body.replaceAll(C.ink, C.paper) };

// One-colour versions: every colour becomes the ink colour and the paper fill drops out.
const mono = (color) => (s) =>
  s.replaceAll(`fill="${C.paper}"`, 'fill="none"').replaceAll(C.ink, color).replaceAll(C.red, color);

const files = {
  "logo-mark-black.svg": mono("#000000")(markSvg) + "\n",
  "logo-mark-white.svg": mono("#FFFFFF")(markSvg) + "\n",
  "logo-wordmark-black.svg": mono("#000000")(wordSvg) + "\n",
  "logo-wordmark-white.svg": mono("#FFFFFF")(wordSvg) + "\n",
};
for (const name of Object.keys(lockups)) {
  files[`${name}.svg`] = lockupSvg(name);
  files[`${name}-black.svg`] = lockupSvg(name, mono("#000000"));
  files[`${name}-white.svg`] = lockupSvg(name, mono("#FFFFFF"));
  files[`${name}-on-dark.svg`] = lockupSvg(name, undefined, wordOnDark);
}
// App icon, two cuts of one composition. Maskable: full-bleed green; the launcher crops it, so the mark fits a
// circle of 72% of the side (the smallest enclosing circle of the rendered mark has r = 47.4 units, centred at
// 45.2, 55.2; at scale 0.75 that is 35.6%), leaving room inside the 80% safe zone. Any: the same on a rounded
// green square (corner as in the OG image), transparent outside it, for browsers that show the icon as is.
const iconMark = `<g transform="translate(16.1 8.6) scale(0.75)">${mark.body}</g>`;
files["app-icon.svg"] = svgDoc(100, 100, iconMark, `<rect width="100" height="100" fill="${C.green}"/>`);
files["app-icon-any.svg"] = svgDoc(100, 100, iconMark, `<rect width="100" height="100" rx="15.6" fill="${C.green}"/>`);
for (const [f, s] of Object.entries(files)) await writeFile(new URL(f, brand), s);

const render = (svg, w, h = w, vbW = 100) => sharp(svg, { density: (72 * w) / vbW }).resize(w, h).png().toBuffer();

// Icons. iOS fills transparency with black and rounds the corners itself, so apple-touch takes the full-bleed cut.
const icon = (size) => render(Buffer.from(files["app-icon.svg"]), size);
const iconAny = (size) => render(Buffer.from(files["app-icon-any.svg"]), size);
for (const size of [192, 512]) {
  await writeFile(new URL(`icon-${size}.png`, pub), await iconAny(size));
  await writeFile(new URL(`icon-maskable-${size}.png`, pub), await icon(size));
}
await writeFile(new URL("apple-touch-icon.png", pub), await icon(180));
await writeFile(new URL("app-icon-1024.png", pngDir), await icon(1024));
await writeFile(new URL("favicon.svg", pub), smallSvg + "\n");

// favicon.ico with 16, 32 and 48 px PNGs inside (PNG-in-ICO: every browser and Windows Vista+).
const small = Buffer.from(smallSvg);
const icoImgs = await Promise.all([16, 32, 48].map((s) => render(small, s, s, 32)));
const head = Buffer.alloc(6 + 16 * icoImgs.length);
head.writeUInt16LE(1, 2);
head.writeUInt16LE(icoImgs.length, 4);
let offset = head.length;
icoImgs.forEach((img, i) => {
  const e = 6 + 16 * i;
  const s = [16, 32, 48][i];
  head.writeUInt8(s, e);
  head.writeUInt8(s, e + 1);
  head.writeUInt16LE(1, e + 4);
  head.writeUInt16LE(32, e + 6);
  head.writeUInt32LE(img.length, e + 8);
  head.writeUInt32LE(offset, e + 12);
  offset += img.length;
});
await writeFile(new URL("favicon.ico", pub), Buffer.concat([head, ...icoImgs]));

// Notification badge (Android, used by public/sw.js): only the alpha counts, so it is the small plate in white
// with the eyes and mouth cut out, on transparent.
const badge = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="3 2 27 28"><mask id="m"><path d="M12.6 25.4 A11.2 11.2 0 1 0 8.8 22.4 L5 29 Z" fill="#fff" stroke="#fff" stroke-width="2" stroke-linejoin="round"/><circle cx="14.2" cy="12" r="1.9"/><circle cx="19.8" cy="12" r="1.9"/><ellipse cx="17" cy="17" rx="2.3" ry="2.6"/></mask><rect x="0" y="0" width="32" height="32" fill="#fff" mask="url(#m)"/></svg>`;
await writeFile(new URL("badge-72.png", pub), await sharp(Buffer.from(badge), { density: (72 * 72) / 27 }).resize(72, 72, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer());

// Instagram profile: same composition as the app icon; the circle crop keeps everything (mark within 72% of the side).
await writeFile(new URL("instagram-profile-1080.png", pngDir), await icon(1080));
// Lockup PNGs for docs, decks and the Hevy portal description.
for (const name of Object.keys(lockups))
  for (const v of ["", "-on-dark"]) {
    const [, , w] = lockups[name](word);
    const px = 1200;
    await writeFile(new URL(`${name}${v}.png`, pngDir), await sharp(Buffer.from(files[`${name}${v}.svg`]), { density: (72 * px) / w }).png().toBuffer());
  }

// Satori renders: OG and the Instagram post/story templates, in the brand fonts.
const gfont = async (family) => {
  const css = await (await fetch(`https://fonts.googleapis.com/css2?family=${family}`)).text();
  const url = css.match(/src: url\((.+?)\) format\('(opentype|truetype)'\)/)?.[1];
  if (!url) throw new Error(`${family} TTF not found in Google Fonts CSS`);
  return (await fetch(url)).arrayBuffer();
};
const fonts = [
  { name: "Reenie Beanie", data: await gfont("Reenie+Beanie"), weight: 400 },
  { name: "Special Elite", data: await gfont("Special+Elite"), weight: 400 },
];
const el = (type, style, children) => ({ type, props: { style, children } });
const img = (svg, width, height, style = {}) => ({
  type: "img",
  props: { src: `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`, width, height, style },
});
const satori = async (file, node, width, height) =>
  writeFile(file, Buffer.from(await new ImageResponse(node, { width, height, fonts }).arrayBuffer()));

// The diary page: ruled paper, red margin, the number circled in red. Copy from the README, not placeholder.
// Each text line is exactly one ruled line (P px), so the handwriting sits on the rules.
const page = (w, P) => {
  const words = (t) => t.split(" ").map((x) => el("span", { height: P, marginRight: P * 0.18 }, x));
  return el("div", { display: "flex", flexDirection: "column", width: w, padding: `${P * 0.4}px 48px ${P * 0.6}px 116px`, background: C.paper, backgroundImage: `repeating-linear-gradient(180deg, transparent 0px, transparent ${P - 3}px, #D8CDB4 ${P - 3}px, #D8CDB4 ${P}px)`, backgroundPosition: `0 ${P * 0.4}px`, transform: "rotate(-2deg)", position: "relative", color: C.ink }, [
    el("div", { position: "absolute", left: 88, top: 0, bottom: 0, width: 4, background: C.red }, ""),
    el("div", { height: P, display: "flex", alignItems: "flex-end", paddingBottom: 12, fontFamily: "Special Elite", fontSize: 34, letterSpacing: 2 }, "THE LOCKER"),
    el("div", { display: "flex", flexWrap: "wrap", alignItems: "center", fontFamily: "Reenie Beanie", fontSize: P * 0.95, lineHeight: `${P}px` }, [
      ...words("You vanished for"),
      el("span", { height: P * 0.82, lineHeight: `${P * 0.82 - 10}px`, border: `5px solid ${C.red}`, borderRadius: "50%", padding: "0 20px", marginRight: P * 0.18, transform: "rotate(-4deg)" }, "6 weeks."),
      ...words("I kept your padlock warm."),
    ]),
  ]);
};
const footer = el("div", { display: "flex", alignItems: "center", justifyContent: "space-between", width: "100%" }, [
  img(files["logo-lockup-horizontal-on-dark.svg"], 480, (480 * 92) / (H.w - 10)),
  el("div", { fontFamily: "Special Elite", fontSize: 32, color: C.paper }, "What does your gym think?"),
]);
const igFrame = (h, pad) =>
  el("div", { width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", alignItems: "center", padding: pad, background: C.green }, [
    el("div", { display: "flex" }, ""),
    page(920, h > 1500 ? 124 : 108),
    footer,
  ]);
await satori(new URL("instagram-post-1080x1350.png", pngDir), igFrame(1350, "90px 70px 70px"), 1080, 1350);
// Story: the top 250 px and bottom 250 px stay free for Instagram's own UI.
await satori(new URL("instagram-story-1080x1920.png", pngDir), igFrame(1920, "250px 70px 250px"), 1080, 1920);

await satori(
  new URL("og.png", pub),
  el("div", { width: "100%", height: "100%", display: "flex", alignItems: "center", gap: 64, padding: "0 90px", background: C.paper, color: C.ink }, [
    img(files["app-icon.svg"], 360, 360, { borderRadius: 56 }),
    el("div", { display: "flex", flexDirection: "column" }, [
      img(wordSvg, 600, (600 * wh) / ww),
      el("div", { fontFamily: "Special Elite", fontSize: 38, marginTop: 28 }, "Your gym keeps a diary about you."),
    ]),
  ]),
  1200,
  630,
);
await writeFile(new URL("og-1200x630.png", pngDir), await readFile(new URL("og.png", pub)));
console.log("brand kit written to brand/ and public/");
