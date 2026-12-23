import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { ENTRY_MAX_CHARS, ENTRY_MAX_WORDS } from "@/writer/writer";
import { dayLabel, dayOf, noteAt, noteMeta } from "@/lib/zone";
import { CAST } from "@/cast/art";
import { cardFileName } from "./file-name";
import { LAYOUT, MIN_SIZE, NOTE, cardImage, entryFontSize, noteLayout, splitForCircle, textBottom } from "./card";

// Old pages (before ENTRY_MAX_CHARS): 45 words, long ones.
const LONGEST = Array.from({ length: ENTRY_MAX_WORDS }, (_, i) => (i === 0 ? "234" : "everything")).join(" ");
// QA 39: an old 45-word page of ~360 characters.
const LONG_REAL =
  "234 sets of everything you could possibly imagine, logged across fourteen relentless months, and somehow not a single one of them was for me, the forgotten muscle holding up every heavy barbell, every awkward dumbbell, every questionable machine you ever touched, while you kept telling everybody in the locker room that consistency was your favourite thing.";
// Worst glyphs: capital W is the widest letter.
const CAPS = ["REMINDER:", ...Array.from({ length: ENTRY_MAX_WORDS - 1 }, () => "WWWWWWW")].join(" ");
// The longest the writer allows now: ENTRY_MAX_CHARS, cut at a word. Real sentences, not only long words (those can go a bit under).
const atMax = (t: string) => t.slice(0, t.lastIndexOf(" ", ENTRY_MAX_CHARS));
const ALLOWED = [atMax(LONG_REAL), atMax("I counted 9. You never asked me how I was doing. I'm fine. Really. I'll be here, waiting, like always, while you pretend the other benches in this gym were ever going to love you the way I did.")];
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
  it("the bilhete shows the same day as the card", () => {
    expect(dayLabel(lateNight, "America/Sao_Paulo")).toBe("Tue, Dec 22");
    expect(dayLabel(lateNight, "Mars/Olympus")).toBe("Wed, Dec 23");
  });
});

describe("the card's meta line: the feed's, the event's time, never the day the card was made", () => {
  const madeToday = new Date("2026-12-23T18:00:00Z");
  it("an old workout's page shows its workout and start time", () => {
    const page = { kind: "entry" as const, title: "Chest Day", startTime: new Date("2026-12-09T15:00:00Z"), createdAt: madeToday };
    expect(noteMeta(page, "UTC")).toBe("Chest Day ·\u00a03:00\u00a0PM");
    expect(noteAt(page)).toEqual(page.startTime);
  });
  it("a recado shows only when it was left", () => {
    expect(noteMeta({ kind: "note", createdAt: new Date("2026-12-09T21:12:00Z") }, "UTC")).toBe("Left in your locker ·\u00a09:12\u00a0PM");
  });
  it("Los Angeles near midnight: the lifter's hour, not UTC's", () => {
    // 07:55 UTC on Dec 10 is 11:55 PM on Dec 9 in LA.
    const late = { kind: "entry" as const, title: "Leg Day", startTime: new Date("2026-12-10T07:55:00Z"), createdAt: madeToday };
    expect(noteMeta(late, "America/Los_Angeles")).toBe("Leg Day ·\u00a011:55\u00a0PM");
    expect(noteMeta(late, "Mars/Olympus")).toBe("Leg Day ·\u00a07:55\u00a0AM");
  });
});

describe("handwriting size (QA 39)", () => {
  it.each(["1x1", "9x16"] as const)("%s: the longest allowed entry stays on the paper, above the tape", (format) => {
    for (const text of [LONGEST, LONG_REAL, CAPS, atMax(LONGEST), ...ALLOWED]) expect(textBottom(text, entryFontSize(text, format), format)).toBeLessThanOrEqual(LAYOUT[format].tapeTop);
  });

  it.each(["1x1", "9x16"] as const)("%s: every entry the writer allows gets ≥ 78 px (28 px seen 390 px wide)", (format) => {
    for (const text of ALLOWED) {
      expect(text.length).toBeLessThanOrEqual(ENTRY_MAX_CHARS);
      expect(entryFontSize(text, format), text).toBeGreaterThanOrEqual(MIN_SIZE);
    }
  });

  it("short entries keep the big letters; longer ones only get smaller", () => {
    expect(entryFontSize("66 days. You walked out. They never do.", "1x1")).toBe(LAYOUT["1x1"].maxSize);
    expect(entryFontSize("66 days. You walked out. They never do.", "9x16")).toBe(LAYOUT["9x16"].maxSize);
    expect(entryFontSize(LONG_REAL, "1x1")).toBeLessThan(LAYOUT["1x1"].maxSize);
    expect(entryFontSize(LONGEST, "1x1")).toBeLessThanOrEqual(entryFontSize(LONG_REAL, "1x1"));
  });
});

describe("card 1:1", () => {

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

describe("a long workout title (Hevy's free text)", () => {
  const page = (title: string) => ({ kind: "entry" as const, text: "234 sets and not one for me. I counted.", character: "abdominals", role: "exhausted", title, startTime: new Date("2026-12-09T23:00:00Z"), createdAt: new Date("2026-12-23T18:00:00Z") });
  const LONG = "Push Day — Heavy Bench, Incline DB & Triceps Finisher + Abs!";
  // Raw pixels of the card above the meta line (art and NAME: a second meta line would push the centered NAME up)
  // and below it (the handwriting down to the tape). Only the meta line itself may differ.
  const around = async (title: string, format: "1x1" | "9x16") => {
    const L = LAYOUT[format];
    const png = Buffer.from(await (await cardImage(page(title), format)).arrayBuffer());
    const column = L.name * 1.2 + 10 + L.meta * 1.2;
    const nameBottom = Math.floor(L.artTop + (L.art - column) / 2 + L.name * 1.2) - 2;
    const raw = (top: number, height: number) => sharp(png).extract({ left: 0, top, width: L.width, height }).raw().toBuffer();
    return Buffer.concat([await raw(0, nameBottom), await raw(L.artTop + L.art, L.tapeTop - L.artTop - L.art)]);
  };
  it.each(["1x1", "9x16"] as const)("%s: one line, cut with an ellipsis, never over the NAME or the note text", async (format) => {
    expect(LONG).toHaveLength(60);
    expect((await around(LONG, format)).equals(await around("Chest Day", format))).toBe(true);
  }, 30_000);
});

describe("download name", () => {
  it("the event's day in the lifter's zone, not UTC's", () => {
    // 9 PM in São Paulo on Dec 9 is 00:00 UTC on Dec 10.
    const e = { id: "abcdef12-0000", kind: "entry" as const, startTime: new Date("2026-12-10T00:00:00Z"), createdAt: new Date("2026-12-23T18:00:00Z") };
    expect(cardFileName({ ...e, timeZone: "America/Sao_Paulo" }, "1x1")).toBe("from-the-gym-2026-12-09-abcdef12-1x1.png");
    expect(cardFileName(e, "1x1")).toBe("from-the-gym-2026-12-10-abcdef12-1x1.png");
  });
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

describe("card do recado (docs/design/diary/cards.html)", () => {
  it("a tira tem a altura do texto, no mínimo NOTE.minLines, centralizada na sua área; no 9:16 nada nos 250 px de cima (fita a 26 px acima)", () => {
    for (const format of ["1x1", "9x16"] as const) {
      const room = NOTE.room[format];
      const short = noteLayout("4 days, the last time you vanished.", format);
      const long = noteLayout(LONG_REAL, format);
      expect(short.lines).toBe(NOTE.minLines);
      expect(long.height).toBeGreaterThan(short.height);
      for (const l of [short, long, noteLayout(CAPS, format)]) {
        expect(l.top).toBeGreaterThanOrEqual(room.top);
        expect(l.top + l.height).toBeLessThanOrEqual(room.bottom);
      }
      expect(Math.abs(short.top + short.height / 2 - (room.top + room.bottom) / 2)).toBeLessThanOrEqual(1);
    }
    expect(NOTE.room["9x16"].top - 26 - 14).toBeGreaterThanOrEqual(250); // tape above the slip, plus its tilt
    expect(NOTE.room["9x16"].bottom).toBeLessThan(LAYOUT["9x16"].tapeTop);
  });
});

describe("the NOTE stamp (QA 55)", () => {
  // The cast's longest names: their NAME (and the meta line) stays clear of the stamp, in both formats.
  const longest = [...CAST].sort((a, b) => b.name.length - a.name.length).slice(0, 3);
  const CLEAR = 16;
  it.each(["1x1", "9x16"] as const)("%s: at least 16 px between the stamp and the longest names", async (format) => {
    for (const c of longest) {
      const entry = { kind: "note" as const, text: "4 days, the last time you vanished.", character: c.id, role: "exhausted", createdAt: new Date("2026-12-23T05:12:00Z") };
      const png = Buffer.from(await (await cardImage(entry, format)).arrayBuffer());
      const { top } = noteLayout(entry.text, format);
      const height = NOTE.pad + NOTE.head;
      const { data, info } = await sharp(png).extract({ left: 0, top, width: 1080, height }).raw().toBuffer({ resolveWithObject: true });
      // Per row: the rightmost ink of the header text (#4A5468) and the leftmost red of the stamp (#C8321E).
      const ink: number[] = [], red: number[] = [];
      for (let y = 0; y < height; y++)
        for (let x = 0; x < 1080; x++) {
          const i = (y * 1080 + x) * info.channels;
          const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
          if (Math.abs(r - 0x4a) < 24 && Math.abs(g - 0x54) < 24 && Math.abs(b - 0x68) < 24) ink[y] = Math.max(ink[y] ?? 0, x);
          if (r > 160 && g < 110 && b < 100) red[y] ??= x;
        }
      expect(red.some((x) => x !== undefined), c.name).toBe(true);
      for (let y = 0; y < height; y++)
        for (let d = -CLEAR; d <= CLEAR; d++)
          if (ink[y] !== undefined && red[y + d] !== undefined) expect(red[y + d] - ink[y], `${c.name} row ${y}`).toBeGreaterThanOrEqual(CLEAR);
    }
  }, 30_000);
});
