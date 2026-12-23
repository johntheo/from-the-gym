import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { CAST, type CharacterId, type Role, characterSvg } from "@/cast/art";
import { exerciseName } from "@/facts/facts";

// Página do diário as an image (Satori): 1:1 for Hevy (it shrinks everything to fit 800x800), 9:16 for stories.
// Caderno do armário (docs/SPEC.md#visual, tokens from docs/brand/ui-identity.md): a ruled paper note on the locker green,
// red margin, Reenie Beanie for the character, Special Elite for the rest, the number circled in red, masking tape.

export const FORMATS = ["1x1", "9x16"] as const;
export type CardFormat = (typeof FORMATS)[number];
export type CardEntry = { text: string; character: string; role: string; createdAt: Date; timeZone?: string };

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
const LOGO_RATIO = 381.96 / 92; // viewBox of brand/logo-lockup-horizontal-on-dark.svg

// Everything in card pixels. The note is the paper; the locker green shows around it and holds the logo.
// 1:1: text stays ≥150px from the sides, so Instagram's 3:4 profile grid doesn't crop it.
// 9:16: art and tape stay out of the top and bottom 270px, where the Stories UI sits; the logo ends above the last 250px.
export const LAYOUT = {
  "1x1": {
    width: 1080, height: 1080, note: { top: 36, bottom: 930 }, left: 156, right: 150,
    art: 200, artTop: 72, rulesFrom: 336, sizes: [88, 76, 62], date: 60, name: 40, tape: 36, tapeTop: 896, logo: 60, logoTop: 996,
  },
  "9x16": {
    width: 1080, height: 1920, note: { top: 36, bottom: 1520 }, left: 156, right: 100,
    art: 300, artTop: 290, rulesFrom: 660, sizes: [104, 92, 80], date: 80, name: 44, tape: 40, tapeTop: 1482, logo: 72, logoTop: 1590,
  },
} as const;
const BORDER = 36;

/** Handwriting size for the entry: shorter texts get bigger letters. Entries are ≤45 words (src/writer). */
export function entryFontSize(text: string, format: CardFormat): number {
  const [big, mid, small] = LAYOUT[format].sizes;
  return text.length <= 110 ? big : text.length <= 190 ? mid : small;
}

// shortcut: circles the first number in the text; the entry row doesn't keep keyNumber(), and the
// fallback texts lead with it. Store the number on the entry if an LLM text ever leads with another one.
export function splitForCircle(text: string): { word: string; circled: boolean }[] {
  const words = text.split(/\s+/).filter(Boolean);
  const i = words.findIndex((w) => /\d/.test(w));
  return words.map((word, j) => ({ word, circled: j === i }));
}

/** "December 22", in the lifter's zone (IANA). A zone the runtime doesn't know falls back to UTC instead of breaking the page. */
export function dayOf(d: Date, timeZone = "UTC"): string {
  const day = (zone: string) => d.toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: zone });
  try {
    return day(timeZone);
  } catch {
    return day("UTC");
  }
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
  (logo ??= readFile(join(process.cwd(), "src/cards/brand/logo-lockup-horizontal-on-dark.svg")).then(
    (b) => `data:image/svg+xml;base64,${b.toString("base64")}`,
    (err) => {
      logo = undefined;
      throw err;
    },
  ));

export async function cardImage(entry: CardEntry, format: CardFormat, headers?: HeadersInit): Promise<ImageResponse> {
  const L = LAYOUT[format];
  const text = exerciseName(entry.text); // pages written before the writer dropped "(Barbell)"
  const size = entryFontSize(text, format);
  const line = Math.round(size * 1.05);
  const character = CAST.find((c) => c.id === entry.character);
  const svg = characterSvg(entry.character as CharacterId, entry.role as Role);
  const rules = Array.from({ length: Math.floor((L.note.bottom - L.rulesFrom) / line) + 1 }, (_, i) => L.rulesFrom + i * line);
  const textWidth = L.width - L.left - L.right;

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
            <div style={{ fontFamily: "Reenie Beanie", fontSize: L.date, lineHeight: 1 }}>{dayOf(entry.createdAt, entry.timeZone)}</div>
            <div style={{ fontFamily: "Special Elite", fontSize: L.name, lineHeight: 1.2, marginTop: 12, color: INK_MUTED, letterSpacing: "0.06em" }}>
              {(character?.name ?? entry.character).toUpperCase()}
            </div>
          </div>
        </div>

        {/* Line height = rule gap and the first baseline on the first rule, so the handwriting sits on the lines. */}
        <div
          style={{
            position: "absolute", left: L.left, width: textWidth, top: L.rulesFrom - Math.round(line * 0.72),
            display: "flex", flexWrap: "wrap", columnGap: Math.round(size * 0.26),
            fontFamily: "Reenie Beanie", fontSize: size, lineHeight: `${line}px`,
          }}
        >
          {splitForCircle(text).map(({ word, circled }, i) =>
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
              <div key={i} style={{ display: "flex", maxWidth: textWidth, wordBreak: "break-all" }}>{word}</div>
            ),
          )}
        </div>

        <div style={{ position: "absolute", left: 0, right: 0, top: L.tapeTop, display: "flex", justifyContent: "center" }}>
          <div
            style={{
              display: "flex", background: TAPE, color: INK, padding: "12px 32px", transform: "rotate(-1.5deg)",
              fontFamily: "Special Elite", fontSize: L.tape, borderRadius: 2, boxShadow: SHADOW_NOTE,
            }}
          >
            {TAPE_TEXT}
          </div>
        </div>

        {/* eslint-disable-next-line @next/next/no-img-element -- Satori only knows plain <img> */}
        <img
          src={await loadLogo()}
          width={Math.round(L.logo * LOGO_RATIO)}
          height={L.logo}
          alt=""
          style={{ position: "absolute", top: L.logoTop, left: Math.round((L.width - L.logo * LOGO_RATIO) / 2) }}
        />
      </div>
    ),
    { width: L.width, height: L.height, fonts: await loadFonts(), headers },
  );
}
