import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { CAST, type CharacterId, type Role, characterSvg } from "@/cast/art";

// Página do diário as an image (Satori): 1:1 for Hevy (it shrinks everything to fit 800x800), 9:16 for stories.
// Caderno do armário (docs/SPEC.md#visual, tokens from docs/brand/ui-identity.md): a ruled paper note on the locker green,
// red margin, Reenie Beanie for the character, Special Elite for the rest, the number circled in red, masking tape.

export const FORMATS = ["1x1", "9x16"] as const;
export type CardFormat = (typeof FORMATS)[number];
export type CardEntry = { text: string; character: string; role: string; createdAt: Date };

const INK = "#1D2A4A";
const INK_MUTED = "#4A5468";
const PAPER = "#F6F0E1";
const LOCKER = "#2E4A3B";
const RED = "#C8321E";
const RULE = "#D8CDB4";
const SHADOW_NOTE = "0 1px 0 rgba(0,0,0,0.15), 0 6px 14px -6px rgba(0,0,0,0.45)";
const BORDER = 36; // locker green around the note
export const FOOTER = "From the Gym · What does your gym think?";

const LAYOUT = {
  "1x1": { width: 1080, height: 1080, art: 230, top: 56, rulesFrom: 352, sizes: [96, 82, 68], name: 32, date: 64, tape: 30 },
  "9x16": { width: 1080, height: 1920, art: 400, top: 150, rulesFrom: 700, sizes: [120, 104, 90], name: 40, date: 84, tape: 34 },
} as const;
const MARGIN_X = 120;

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

const date = (d: Date) => d.toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" });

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

export async function cardImage(entry: CardEntry, format: CardFormat, headers?: HeadersInit): Promise<ImageResponse> {
  const L = LAYOUT[format];
  const size = entryFontSize(entry.text, format);
  const line = Math.round(size * 1.05);
  const character = CAST.find((c) => c.id === entry.character);
  const svg = characterSvg(entry.character as CharacterId, entry.role as Role);
  const rules = Array.from({ length: Math.floor((L.height - L.rulesFrom) / line) }, (_, i) => L.rulesFrom + i * line);

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", padding: BORDER, background: LOCKER }}>
      <div
        style={{
          width: "100%", height: "100%", display: "flex", position: "relative", overflow: "hidden",
          background: PAPER, color: INK, borderRadius: 2, boxShadow: SHADOW_NOTE, transform: "rotate(-0.8deg)",
        }}
      >
        {rules.map((y) => (
          <div key={y} style={{ position: "absolute", left: 0, right: 0, top: y, height: 2, background: RULE }} />
        ))}
        <div style={{ position: "absolute", left: MARGIN_X - 24, top: 0, bottom: 0, width: 2, background: RED }} />

        <div style={{ position: "absolute", left: MARGIN_X, right: 60, top: L.top, display: "flex", alignItems: "center", gap: 36 }}>
          {/* eslint-disable-next-line @next/next/no-img-element -- Satori only knows plain <img> */}
          <img src={`data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`} width={L.art} height={L.art} alt="" />
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ fontFamily: "Reenie Beanie", fontSize: L.date, lineHeight: 1 }}>{date(entry.createdAt)}</div>
            <div style={{ fontFamily: "Special Elite", fontSize: L.name, marginTop: 12, color: INK_MUTED, letterSpacing: "0.08em" }}>
              {(character?.name ?? entry.character).toUpperCase()}
            </div>
          </div>
        </div>

        {/* Line height = rule gap and the first baseline on the first rule, so the handwriting sits on the lines. */}
        <div
          style={{
            position: "absolute", left: MARGIN_X, right: 64, top: L.rulesFrom - Math.round(line * 0.72),
            display: "flex", flexWrap: "wrap", columnGap: Math.round(size * 0.26),
            fontFamily: "Reenie Beanie", fontSize: size, lineHeight: `${line}px`,
          }}
        >
          {splitForCircle(entry.text).map(({ word, circled }, i) =>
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
              <div key={i} style={{ display: "flex" }}>{word}</div>
            ),
          )}
        </div>

        <div
          style={{
            position: "absolute", left: 0, right: 0, bottom: Math.round(L.height * 0.035), display: "flex", justifyContent: "center",
          }}
        >
          <div
            style={{
              display: "flex", background: "#e9dcae", color: "#3a3424", padding: "14px 34px", transform: "rotate(-1.5deg)",
              fontFamily: "Special Elite", fontSize: L.tape, borderRadius: 2, boxShadow: SHADOW_NOTE,
            }}
          >
            {FOOTER}
          </div>
        </div>
      </div>
      </div>
    ),
    { width: L.width, height: L.height, fonts: await loadFonts(), headers },
  );
}
