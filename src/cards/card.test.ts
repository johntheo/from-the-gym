import { describe, expect, it } from "vitest";
import { ENTRY_MAX_WORDS } from "@/writer/writer";
import { LAYOUT, cardImage, dayOf, entryFontSize, splitForCircle } from "./card";

// The longest entry the writer allows (45 words), with long words.
const LONGEST = Array.from({ length: ENTRY_MAX_WORDS }, (_, i) => (i === 0 ? "234" : "everything")).join(" ");
const pngSize = (b: Buffer) => [b.readUInt32BE(16), b.readUInt32BE(20)];

describe("date on the card and the page", () => {
  const lateNight = new Date("2026-12-23T01:30:00Z");
  it("is the day in the lifter's time zone", () => {
    expect(dayOf(lateNight, "America/Sao_Paulo")).toBe("December 22");
    expect(dayOf(lateNight, "Asia/Tokyo")).toBe("December 23");
  });
  it("falls back to UTC without a zone or with a broken one", () => {
    expect(dayOf(lateNight)).toBe("December 23");
    expect(dayOf(lateNight, "Not/AZone")).toBe("December 23");
  });
});

describe("card 1:1", () => {
  it("stays legible shrunk to 800x800: handwriting ≥ 44px even for the longest entry", () => {
    expect(entryFontSize(LONGEST, "1x1") * (800 / 1080)).toBeGreaterThanOrEqual(44);
  });

  it("keeps the text out of Instagram's 3:4 grid crop (135px each side)", () => {
    expect(Math.min(LAYOUT["1x1"].left, LAYOUT["1x1"].right)).toBeGreaterThanOrEqual(150);
  });

  it("renders a 1080x1080 PNG (and 9:16 as 1080x1920)", async () => {
    const entry = { text: LONGEST, character: "abdominals", role: "exhausted", createdAt: new Date("2026-12-23") };
    const square = await cardImage(entry, "1x1");
    expect(square.headers.get("content-type")).toBe("image/png");
    expect(pngSize(Buffer.from(await square.arrayBuffer()))).toEqual([1080, 1080]);
    const story = await cardImage(entry, "9x16");
    expect(pngSize(Buffer.from(await story.arrayBuffer()))).toEqual([1080, 1920]);
  }, 30_000);
});

describe("card 9:16", () => {
  it("keeps art, tape and logo out of the Stories UI (top 270px; bottom 270px, 250px for the logo)", () => {
    const L = LAYOUT["9x16"];
    expect(L.artTop).toBeGreaterThanOrEqual(270);
    expect(L.tapeTop + L.tape + 24 + 10).toBeLessThanOrEqual(L.height - 270); // font + padding + tilt
    expect(L.logoTop + L.logo).toBeLessThanOrEqual(L.height - 250);
    expect(L.logoTop - (L.tapeTop + L.tape + 24 + 10)).toBeGreaterThanOrEqual(L.logo / 4); // logo breathing room
  });
});

describe("splitForCircle", () => {
  it("circles only the first word with a number", () => {
    expect(splitForCircle("100 kg for 5. Again.").filter((w) => w.circled).map((w) => w.word)).toEqual(["100"]);
    expect(splitForCircle("You came 27 times.").find((w) => w.circled)?.word).toBe("27");
    expect(splitForCircle("No digits here.").some((w) => w.circled)).toBe(false);
  });
});
