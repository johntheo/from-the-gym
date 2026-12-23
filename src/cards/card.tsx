import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { CAST, type CharacterId, type Role, characterSvg } from "@/cast/art";
import { exerciseName } from "@/facts/facts";
import { noteMeta, type Timed } from "@/lib/zone";

// Página do diário as an image (Satori): 1:1 for Hevy (it shrinks everything to fit 800x800), 9:16 for stories.
// Caderno do armário (docs/SPEC.md#visual, tokens from docs/brand/ui-identity.md): a ruled paper note on the locker green,
// red margin, Reenie Beanie for the character, Special Elite for the rest, the number circled in red, masking tape.

export const FORMATS = ["1x1", "9x16"] as const;
export type CardFormat = (typeof FORMATS)[number];
/** `kind` "note": a recado's card, a slip taped to the locker with a NOTE stamp instead of a ruled diary page. */
// No date on the card (it read as the day it was made): noteMeta's line instead, the event's time in the lifter's zone.
export type CardEntry = Timed & { text: string; character: string; role: string; timeZone?: string };

// Tokens from docs/brand/ui-identity.md (Satori can't read CSS variables, so the values are repeated here).
const INK = "#1D2A4A";
const INK_MUTED = "#4A5468";
const PAPER = "#F6F0E1";
const LOCKER = "#2E4A3B";
const RED = "#C8321E";
const RULE = "#D8CDB4";
const TAPE = "#E9D9A6"; // --tape (#58)
const SHADOW_NOTE = "0 1px 0 rgba(0,0,0,0.15), 0 6px 14px -6px rgba(0,0,0,0.45)";
export const TAPE_TEXT = "What does your gym think?";
export const NOTE_TAPE_TEXT = "My gym left me a note.";
export const DOMAIN = "FromTheGym.xyz"; // next to the mark, so whoever sees the image finds the site

// Everything in card pixels. The note is the paper; the locker green shows around it and holds the logo.
// 1:1: text stays ≥150px from the sides, so Instagram's 3:4 profile grid doesn't crop it.
// 9:16: art and tape stay out of the top and bottom 270px, where the Stories UI sits; the mark and domain end ~330px above the bottom, clear of the reply bar.
export const LAYOUT = {
  "1x1": {
    width: 1080, height: 1080, note: { top: 36, bottom: 930 }, left: 156, right: 150,
    art: 200, artTop: 72, rulesFrom: 336, maxSize: 88, meta: 26, name: 40, tape: 36, tapeTop: 896, logo: 60, logoTop: 996,
  },
  "9x16": {
    width: 1080, height: 1920, note: { top: 36, bottom: 1440 }, left: 156, right: 100,
    art: 300, artTop: 290, rulesFrom: 660, maxSize: 104, meta: 30, name: 44, tape: 40, tapeTop: 1402, logo: 72, logoTop: 1510,
  },
} as const;
const BORDER = 36;

// Reenie Beanie advance widths, in hundredths of an em, for ASCII 32–126 (read from src/cards/fonts/ReenieBeanie.ttf).
// Anything else counts as the widest glyph. Satori has no measuring API, so the card estimates the wrap from these.
const ADVANCE = [
  41, 23, 23, 64, 37, 63, 33, 18, 24, 29, 34, 32, 18, 26, 14, 31, 36, 29, 37, 37, 40, 35, 30, 39, 42, 40, 20, 20, 47, 39, 46, 39,
  53, 41, 57, 52, 45, 37, 34, 47, 38, 52, 37, 47, 38, 51, 47, 40, 36, 49, 51, 46, 43, 40, 33, 56, 41, 31, 56, 37, 31, 55, 58, 32,
  27, 49, 33, 37, 36, 35, 39, 33, 38, 16, 16, 40, 21, 52, 35, 28, 38, 30, 32, 31, 32, 37, 28, 39, 37, 28, 41, 42, 41, 46, 56,
];
const WIDEST = 64;
const SAFETY = 1.05; // rendering and kerning drift
const wordEm = (word: string) => [...word].reduce((em, ch) => em + (ADVANCE[ch.charCodeAt(0) - 32] ?? WIDEST), 0) / 100;

const lineHeight = (size: number) => Math.round(size * 1.05);
const gap = (size: number) => Math.round(size * 0.26);

/** Lines the text takes at this size in `width` px: greedy wrap, like Satori's flex-wrap, with the font's real letter widths. */
function lineCount(text: string, size: number, width: number): number {
  let lines = 1;
  let x = 0;
  splitForCircle(text).forEach(({ word, circled }) => {
    const w = wordEm(word) * SAFETY * size + (circled ? size * 0.24 : 0);
    if (w > width) {
      // break-all: a word longer than the line takes lines of its own
      lines += (x ? 1 : 0) + Math.ceil(w / width) - 1;
      x = w % width;
    } else if (x && x + gap(size) + w > width) {
      lines++;
      x = w;
    } else x += (x ? gap(size) : 0) + w;
  });
  return lines;
}

/** Where the handwriting ends (card px) on a diary page at this size. */
export function textBottom(text: string, size: number, format: CardFormat): number {
  const L = LAYOUT[format];
  const line = lineHeight(size);
  return L.rulesFrom - Math.round(line * 0.72) + lineCount(text, size, L.width - L.left - L.right) * line;
}

// A recado's slip (docs/design/diary/cards.html): narrower than the page, as tall as its text (at least NOTE_MIN_LINES),
// centered in `room`. 9:16: the room keeps the slip, its tape and stamp out of the top 250 px (Stories UI).
export const NOTE = {
  left: 120, width: 840, pad: 70, art: 150, head: 150 + 24, bottom: 56, maxSize: 88, minLines: 3,
  // The NAME stops short of the stamp (QA 55): every cast name fits in 2 lines here, the longest included.
  name: 36, nameWidth: 336,
  room: { "1x1": { top: 70, bottom: 870 }, "9x16": { top: 290, bottom: 1370 } },
} as const;

/** The recado's handwriting size and lines: the biggest size whose slip fits its room. */
export function noteLayout(text: string, format: CardFormat) {
  const { top, bottom } = NOTE.room[format];
  const width = NOTE.width - 2 * NOTE.pad;
  for (let size: number = NOTE.maxSize; ; size -= 2) {
    const lines = Math.max(NOTE.minLines, lineCount(text, size, width));
    const height = NOTE.pad + NOTE.head + lines * lineHeight(size) + NOTE.bottom;
    if (height <= bottom - top || size <= 24) return { size, lines, height, top: Math.round(top + (bottom - top - height) / 2) };
  }
}

// Reenie Beanie never under 28 px (ui-identity.md) once the card is seen 390 px wide: 28 × 1080 / 390.
// The writer keeps entries short enough for it (ENTRY_MAX_CHARS); older, longer pages shrink further rather than run off the paper.
export const MIN_SIZE = 78;

/** Handwriting size for the entry: the biggest that ends above the tape (QA 39), never cut. */
export function entryFontSize(text: string, format: CardFormat): number {
  const { maxSize, tapeTop } = LAYOUT[format];
  let size = maxSize;
  while (size > 24 && textBottom(text, size, format) > tapeTop - 12) size -= 2; // 12: the tape's tilt
  return size;
}

// shortcut: circles the first number in the text; the entry row doesn't keep keyNumber(), and the
// fallback texts lead with it. Store the number on the entry if an LLM text ever leads with another one.
export function splitForCircle(text: string): { word: string; circled: boolean }[] {
  const words = text.split(/\s+/).filter(Boolean);
  const i = words.findIndex((w) => /\d/.test(w));
  return words.map((word, j) => ({ word, circled: j === i }));
}


/** The words as Satori flex items, the first number circled in red. */
function handwriting(text: string, size: number, width: number) {
  const line = lineHeight(size);
  return splitForCircle(text).map(({ word, circled }, i) =>
    circled ? (
      <div key={i} style={{ display: "flex", position: "relative", padding: `0 ${Math.round(size * 0.12)}px` }}>
        {word}
        <div
          style={{
            position: "absolute", left: -Math.round(size * 0.12), right: -Math.round(size * 0.12),
            top: Math.round(line * 0.12), bottom: -Math.round(line * 0.02),
            border: `${Math.max(4, Math.round(size / 16))}px solid ${RED}`, borderRadius: "50%", transform: "rotate(-4deg)",
          }}
        />
      </div>
    ) : (
      // A word longer than the line (a URL, "aaaaaaa…") breaks instead of running off the paper.
      <div key={i} style={{ display: "flex", maxWidth: width, wordBreak: "break-all" }}>{word}</div>
    ),
  );
}

let fonts: Promise<{ name: string; data: Buffer; weight: 400; style: "normal" }[]> | undefined;
const loadFonts = () =>
  (fonts ??= Promise.all(
    [["Reenie Beanie", "ReenieBeanie.ttf"], ["Special Elite", "SpecialElite.ttf"]].map(async ([name, file]) => ({
      name,
      data: await readFile(join(process.cwd(), "src/cards/fonts", file)),
      weight: 400 as const,
      style: "normal" as const,
    })),
  ).catch((err) => {
    fonts = undefined; // don't cache a failed read
    throw err;
  }));

let logo: Promise<string> | undefined;
const loadLogo = () =>
  (logo ??= readFile(join(process.cwd(), "src/cards/brand/logo-mark-small.svg")).then(
    (b) => `data:image/svg+xml;base64,${b.toString("base64")}`,
    (err) => {
      logo = undefined;
      throw err;
    },
  ));

/** The tape with the card's line, and the mark with the domain under it: the same on both kinds. */
// logo-mark-small: the card is seen at 300–390 px (preview, Hevy's feed), where the 60 px mark is under logo-mark.svg's 24 px minimum.
async function footer(format: CardFormat, line: string) {
  const L = LAYOUT[format];
  return (
    <>
      <div style={{ position: "absolute", left: 0, width: L.width, top: L.tapeTop, display: "flex", justifyContent: "center" }}>
        <div
          style={{
            display: "flex", background: TAPE, color: INK, padding: "12px 32px", transform: "rotate(-1.5deg)",
            fontFamily: "Special Elite", fontSize: L.tape, borderRadius: 2, boxShadow: SHADOW_NOTE,
          }}
        >
          {line}
        </div>
      </div>
      <div
        style={{
          position: "absolute", left: 0, width: L.width, top: L.logoTop, height: L.logo, display: "flex", alignItems: "center", justifyContent: "center", gap: Math.round(L.logo * 0.25),
          fontFamily: "Special Elite", fontSize: Math.round(L.logo * 0.62), color: PAPER, letterSpacing: "0.02em",
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- Satori only knows plain <img> */}
        <img src={await loadLogo()} width={L.logo} height={L.logo} alt="" />
        {DOMAIN}
      </div>
    </>
  );
}

/** A recado: a slip taped to the locker door with a red NOTE stamp, as tall as its text (docs/design/diary/cards.html). */
async function noteImage(entry: CardEntry, format: CardFormat, headers?: HeadersInit): Promise<ImageResponse> {
  const L = LAYOUT[format];
  const text = exerciseName(entry.text);
  const { size, lines, height, top } = noteLayout(text, format);
  const line = lineHeight(size);
  const width = NOTE.width - 2 * NOTE.pad;
  const rulesTop = NOTE.pad + NOTE.head;
  const character = CAST.find((c) => c.id === entry.character);
  const svg = characterSvg(entry.character as CharacterId, entry.role as Role);

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", position: "relative", background: LOCKER, color: INK }}>
        <div
          style={{
            position: "absolute", left: NOTE.left, top, width: NOTE.width, height, display: "flex",
            background: PAPER, borderRadius: 4, boxShadow: SHADOW_NOTE, transform: "rotate(-1deg)",
          }}
        >
          {Array.from({ length: lines }, (_, i) => (
            <div key={i} style={{ position: "absolute", left: 0, right: 0, top: rulesTop + (i + 1) * line - 2, height: 2, background: RULE }} />
          ))}
          {/* Two pieces of tape over the slip's top corners: a note left for you, not a diary page (no red margin). */}
          <div style={{ position: "absolute", left: -34, top: -26, width: 170, height: 54, background: TAPE, transform: "rotate(-9deg)" }} />
          <div style={{ position: "absolute", right: -34, top: -26, width: 170, height: 54, background: TAPE, transform: "rotate(7deg)" }} />
          {/* The red rubber stamp: the kind of paper, said once. */}
          <div
            style={{
              position: "absolute", right: 40, top: 40, display: "flex", flexDirection: "column", alignItems: "center",
              border: `5px solid ${RED}`, borderRadius: 6, color: RED, padding: "6px 18px 4px", transform: "rotate(8deg)", fontFamily: "Special Elite",
            }}
          >
            <div style={{ fontSize: 44, lineHeight: 1, letterSpacing: "0.24em", marginRight: "-0.24em" }}>NOTE</div>
          </div>
          <div style={{ position: "absolute", left: NOTE.pad, top: NOTE.pad, display: "flex", alignItems: "center", gap: 26 }}>
            {/* eslint-disable-next-line @next/next/no-img-element -- Satori only knows plain <img> */}
            <img src={`data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`} width={NOTE.art} height={NOTE.art} alt="" />
            <div style={{ display: "flex", flexDirection: "column" }}>
              <div style={{ fontFamily: "Special Elite", fontSize: NOTE.name, lineHeight: 1.2, letterSpacing: "0.08em", color: INK_MUTED, maxWidth: NOTE.nameWidth }}>{(character?.name ?? entry.character).toUpperCase()}</div>
              <div style={{ fontFamily: "Special Elite", fontSize: 26, marginTop: 6, color: INK_MUTED }}>{noteMeta(entry, entry.timeZone ?? "UTC")}</div>
            </div>
          </div>
          {/* Line height = rule gap, each baseline on its rule. */}
          <div
            style={{
              position: "absolute", left: NOTE.pad, width, top: rulesTop + Math.round(line * 0.28) - 2,
              display: "flex", flexWrap: "wrap", columnGap: gap(size), fontFamily: "Reenie Beanie", fontSize: size, lineHeight: `${line}px`,
            }}
          >
            {handwriting(text, size, width)}
          </div>
        </div>
        {await footer(format, NOTE_TAPE_TEXT)}
      </div>
    ),
    { width: L.width, height: L.height, fonts: await loadFonts(), headers },
  );
}

export async function cardImage(entry: CardEntry, format: CardFormat, headers?: HeadersInit): Promise<ImageResponse> {
  if (entry.kind === "note") return noteImage(entry, format, headers);
  const L = LAYOUT[format];
  const text = exerciseName(entry.text); // pages written before the writer dropped "(Barbell)"
  const size = entryFontSize(text, format);
  const line = lineHeight(size);
  const character = CAST.find((c) => c.id === entry.character);
  const svg = characterSvg(entry.character as CharacterId, entry.role as Role);
  const rules = Array.from({ length: Math.floor((L.note.bottom - L.rulesFrom) / line) + 1 }, (_, i) => L.rulesFrom + i * line);
  const textWidth = L.width - L.left - L.right;
  const meta = noteMeta(entry, entry.timeZone ?? "UTC");
  const cut = meta.lastIndexOf(" ·");
  const [title, when] = [meta.slice(0, cut), `\u00a0${meta.slice(cut + 1)}`]; // Satori drops a span's leading space

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", position: "relative", background: LOCKER, color: INK }}>
        <div
          style={{
            position: "absolute", left: BORDER, right: BORDER, top: L.note.top, height: L.note.bottom - L.note.top,
            display: "flex", overflow: "hidden", background: PAPER, borderRadius: 2, boxShadow: SHADOW_NOTE,
          }}
        >
          {rules.map((y) => (
            <div key={y} style={{ position: "absolute", left: 0, right: 0, top: y - L.note.top, height: 2, background: RULE }} />
          ))}
          <div style={{ position: "absolute", left: L.left - BORDER - 24, top: 0, bottom: 0, width: 2, background: RED }} />
        </div>
        <div style={{ position: "absolute", left: L.left, width: textWidth, top: L.artTop, display: "flex", alignItems: "center", gap: 32 }}>
          {/* eslint-disable-next-line @next/next/no-img-element -- Satori only knows plain <img> */}
          <img src={`data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`} width={L.art} height={L.art} alt="" />
          <div style={{ display: "flex", flexDirection: "column", flex: 1, minWidth: 0 }}>
            <div style={{ fontFamily: "Special Elite", fontSize: L.name, lineHeight: 1.2, color: INK_MUTED, letterSpacing: "0.06em" }}>
              {(character?.name ?? entry.character).toUpperCase()}
            </div>
            {/* A label, not the character's voice: Special Elite, one line. Hevy titles are free text: the title gets the ellipsis, the time always shows. */}
            <div style={{ display: "flex", fontFamily: "Special Elite", fontSize: L.meta, marginTop: 10, color: INK_MUTED, whiteSpace: "nowrap" }}>
              <span style={{ overflow: "hidden", textOverflow: "ellipsis", minWidth: 0, flexShrink: 1 }}>{title}</span>
              <span style={{ flexShrink: 0 }}>{when}</span>
            </div>
          </div>
        </div>

        {/* Line height = rule gap and the first baseline on the first rule, so the handwriting sits on the lines. */}
        <div
          style={{
            position: "absolute", left: L.left, width: textWidth, top: L.rulesFrom - Math.round(line * 0.72),
            display: "flex", flexWrap: "wrap", columnGap: gap(size),
            fontFamily: "Reenie Beanie", fontSize: size, lineHeight: `${line}px`,
          }}
        >
          {handwriting(text, size, textWidth)}
        </div>

        {await footer(format, TAPE_TEXT)}
      </div>
    ),
    { width: L.width, height: L.height, fonts: await loadFonts(), headers },
  );
}
