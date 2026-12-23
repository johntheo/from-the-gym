// Cast drawings in the "doodle with face" style (prototype: prototypes/cast-style, variant B).
// rough.js only generates path data here, so the SVG is plain <path>s: no filters, no fonts, Satori-safe.
import rough from "roughjs";
import type { Drawable, Options } from "roughjs/bin/core";

const INK = "#1d2a4a";
const RED = "#c8321e";
const BLUE = "#4a7bd0";
const GREY = "#8a8f99";

export const ROLES = ["clingy", "ex", "forgotten", "noir", "passive-aggressive", "exhausted", "needy"] as const;
/** Papel: clingy = grudento, ex = ex magoado, forgotten = esquecido, noir, passive-aggressive, exhausted = exausto, needy = carente. */
export type Role = (typeof ROLES)[number];

type Pen = {
  l: (x1: number, y1: number, x2: number, y2: number, o?: Options) => Drawable;
  r: (x: number, y: number, w: number, h: number, o?: Options) => Drawable;
  c: (x: number, y: number, d: number, o?: Options) => Drawable;
  e: (x: number, y: number, w: number, h: number, o?: Options) => Drawable;
  p: (d: string, o?: Options) => Drawable;
};
type Kind = "equipment" | "muscle" | "locker" | "day";
type Def = { id: string; name: string; kind: Kind; face: [number, number]; body: (d: Pen) => Drawable[] };

const calendar = (n: number) => (d: Pen) => [
  d.r(16, 18, 68, 72), d.l(16, 34, 84, 34), d.l(32, 12, 32, 24), d.l(68, 12, 68, 24),
  // n tally marks in the header tell the days apart without text
  ...Array.from({ length: n }, (_, i) => d.l(26 + i * 8, 26, 26 + i * 8, 32, { roughness: 0.6 })),
];

// All drawings live in a 100x100 box; `face` is where the eyes go (kept clear of body lines).
const DEFS = [
  // 15 equipment (title keyword or EquipmentCategory) + the generic one
  { id: "the-squat-rack", name: "The Squat Rack", kind: "equipment", face: [50, 62], body: (d) => [d.r(14, 10, 6, 84), d.r(80, 10, 6, 84), d.l(4, 40, 96, 40), d.r(4, 30, 8, 20), d.r(88, 30, 8, 20), d.l(6, 94, 94, 94)] },
  { id: "the-flat-bench", name: "The Flat Bench", kind: "equipment", face: [50, 54], body: (d) => [d.r(10, 46, 80, 22), d.l(20, 68, 20, 92), d.l(80, 68, 80, 92), d.l(12, 92, 28, 92), d.l(72, 92, 88, 92)] },
  { id: "the-leg-press", name: "The Leg Press", kind: "equipment", face: [26, 72], body: (d) => [d.l(10, 94, 72, 22), d.r(10, 60, 32, 32), d.p("M62 14 L88 30 L76 50 L50 34 Z"), d.l(6, 94, 50, 94)] },
  { id: "the-pull-up-bar", name: "The Pull-up Bar", kind: "equipment", face: [50, 58], body: (d) => [d.r(10, 10, 80, 86), d.l(6, 26, 94, 26), d.l(20, 26, 20, 34), d.l(80, 26, 80, 34)] },
  { id: "the-cable-machine", name: "The Cable Machine", kind: "equipment", face: [34, 40], body: (d) => [d.r(14, 8, 40, 88), d.c(70, 30, 10), d.l(54, 26, 66, 26), d.l(70, 35, 70, 70), d.l(62, 72, 78, 72), d.l(20, 70, 48, 70), d.l(20, 78, 48, 78), d.l(20, 86, 48, 86)] },
  { id: "the-treadmill", name: "The Treadmill", kind: "equipment", face: [70, 21], body: (d) => [d.p("M8 86 L92 76 L94 84 L10 94 Z"), d.l(84, 78, 74, 36), d.r(52, 10, 38, 26)] },
  { id: "the-crunch-machine", name: "The Crunch Machine", kind: "equipment", face: [42, 74], body: (d) => [d.l(22, 92, 22, 58), d.l(22, 58, 62, 58), d.l(62, 58, 74, 26), d.r(66, 20, 18, 10), d.l(62, 58, 62, 92), d.l(14, 92, 30, 92), d.l(54, 92, 70, 92)] },
  { id: "the-lat-pulldown", name: "The Lat Pulldown", kind: "equipment", face: [40, 42], body: (d) => [d.r(20, 10, 40, 86), d.l(60, 30, 84, 36), d.l(84, 36, 84, 60), d.l(72, 60, 96, 60), d.r(28, 66, 24, 10)] },
  { id: "the-stationary-bike", name: "The Stationary Bike", kind: "equipment", face: [30, 68], body: (d) => [d.c(30, 70, 38), d.l(46, 62, 66, 44), d.l(58, 38, 76, 38), d.l(66, 44, 66, 38), d.l(26, 51, 22, 34), d.l(14, 34, 30, 34), d.l(10, 94, 84, 94), d.l(66, 44, 66, 94)] },
  { id: "the-barbell", name: "The Barbell", kind: "equipment", face: [50, 50], body: (d) => [d.l(4, 74, 96, 74), d.r(14, 54, 8, 40), d.r(24, 58, 6, 32), d.r(70, 58, 6, 32), d.r(78, 54, 8, 40)] },
  { id: "the-dumbbell-rack", name: "The Dumbbell Rack", kind: "equipment", face: [22, 50], body: (d) => [d.r(8, 28, 28, 46), d.r(64, 28, 28, 46), d.l(36, 50, 64, 50), d.l(36, 54, 64, 54), d.l(4, 86, 96, 86)] },
  { id: "the-kettlebell", name: "The Kettlebell", kind: "equipment", face: [50, 64], body: (d) => [d.p("M34 44 C28 10 72 10 66 44"), d.p("M40 42 C38 22 62 22 60 42"), d.c(50, 66, 58)] },
  { id: "the-weight-plate", name: "The Weight Plate", kind: "equipment", face: [50, 62], body: (d) => [d.c(50, 54, 84), d.c(50, 32, 10), d.c(50, 54, 64, { roughness: 0.8 })] },
  { id: "the-resistance-band", name: "The Resistance Band", kind: "equipment", face: [50, 48], body: (d) => [d.e(50, 52, 76, 52), d.e(50, 52, 64, 40), d.r(2, 46, 10, 12), d.r(88, 46, 10, 12)] },
  { id: "the-suspension-trainer", name: "The Suspension Trainer", kind: "equipment", face: [50, 54], body: (d) => [d.c(50, 10, 10), d.l(50, 15, 30, 74), d.l(50, 15, 70, 74), d.r(42, 28, 16, 10), d.r(22, 74, 16, 8), d.r(62, 74, 16, 8)] },
  { id: "the-machine-in-the-corner", name: "The Machine In The Corner", kind: "equipment", face: [54, 66], body: (d) => [d.l(4, 96, 26, 74), d.l(26, 74, 26, 4), d.r(32, 24, 46, 66), d.r(40, 32, 30, 14), d.c(72, 52, 4), d.l(36, 94, 84, 94)] },
  // 17 muscle groups (Hevy MuscleGroup, minus cardio, full_body, other)
  { id: "abdominals", name: "Abdominals", kind: "muscle", face: [50, 28], body: (d) => [d.r(28, 14, 44, 76), d.l(50, 42, 50, 90), d.l(28, 44, 72, 44), d.l(28, 66, 72, 66)] },
  { id: "shoulders", name: "Shoulders", kind: "muscle", face: [50, 42], body: (d) => [d.p("M12 74 C12 32 38 14 58 18 C80 22 92 42 88 74 C70 62 30 62 12 74 Z")] },
  { id: "biceps", name: "Biceps", kind: "muscle", face: [44, 68], body: (d) => [d.p("M6 88 L62 88 C82 88 90 72 88 52 L86 14 L72 14 L72 44 C60 34 34 38 24 56 L6 60 Z")] },
  { id: "triceps", name: "Triceps", kind: "muscle", face: [50, 50], body: (d) => [d.p("M28 10 L28 68 C28 94 72 94 72 68 L72 10"), d.l(28, 10, 72, 10), d.p("M40 10 L40 30 C40 38 60 38 60 30 L60 10", { roughness: 0.8 })] },
  { id: "forearms", name: "Forearms", kind: "muscle", face: [36, 68], body: (d) => [d.p("M8 62 C30 52 52 50 74 54 L74 80 C52 78 30 82 8 90 Z"), d.l(82, 46, 82, 88), d.r(76, 40, 12, 8), d.r(76, 86, 12, 8)] },
  { id: "quadriceps", name: "Quadriceps", kind: "muscle", face: [50, 44], body: (d) => [d.p("M26 8 C14 40 20 76 34 94 L66 94 C80 76 86 40 74 8 Z"), d.p("M38 62 C44 76 56 76 62 62", { roughness: 0.8 })] },
  { id: "hamstrings", name: "Hamstrings", kind: "muscle", face: [50, 34], body: (d) => [d.p("M26 8 C14 40 20 76 34 94 L66 94 C80 76 86 40 74 8 Z"), d.l(50, 52, 50, 92)] },
  { id: "calves", name: "Calves", kind: "muscle", face: [48, 36], body: (d) => [d.p("M36 6 C18 30 22 60 40 94 L60 94 C64 60 76 30 62 6 Z"), d.l(34, 96, 70, 96)] },
  { id: "glutes", name: "Glutes", kind: "muscle", face: [50, 50], body: (d) => [d.p("M50 30 C30 10 4 30 10 60 C14 84 40 92 50 80 C60 92 86 84 90 60 C96 30 70 10 50 30 Z"), d.l(50, 68, 50, 80)] },
  { id: "abductors", name: "Abductors", kind: "muscle", face: [50, 46], body: (d) => [d.p("M34 6 C14 30 18 70 38 94 L72 94 C76 60 74 30 72 6 Z"), d.l(2, 50, 16, 50), d.p("M10 44 L2 50 L10 56")] },
  { id: "adductors", name: "Adductors", kind: "muscle", face: [52, 44], body: (d) => [d.p("M28 6 C24 40 30 70 40 94 L70 94 C78 60 80 30 74 6 Z"), d.l(84, 50, 98, 50), d.p("M90 44 L84 50 L90 56")] },
  { id: "lats", name: "Lats", kind: "muscle", face: [50, 38], body: (d) => [d.p("M10 14 L90 14 C86 40 70 70 50 92 C30 70 14 40 10 14 Z")] },
  { id: "upper_back", name: "Upper Back", kind: "muscle", face: [50, 46], body: (d) => [d.p("M12 20 L88 20 L80 84 L20 84 Z"), d.p("M24 34 C30 52 34 58 36 68", { roughness: 0.8 }), d.p("M76 34 C70 52 66 58 64 68", { roughness: 0.8 })] },
  { id: "traps", name: "Traps", kind: "muscle", face: [50, 42], body: (d) => [d.p("M50 6 L92 40 L50 94 L8 40 Z")] },
  { id: "lower_back", name: "Lower Back", kind: "muscle", face: [50, 48], body: (d) => [d.r(18, 28, 64, 64), d.l(50, 68, 50, 90), d.l(44, 74, 56, 74), d.l(44, 84, 56, 84)] },
  { id: "chest", name: "Chest", kind: "muscle", face: [50, 40], body: (d) => [d.p("M50 22 C30 14 10 20 8 44 C10 68 36 72 50 62 C64 72 90 68 92 44 C90 20 70 14 50 22 Z")] },
  { id: "neck", name: "Neck", kind: "muscle", face: [50, 36], body: (d) => [d.l(36, 8, 36, 70), d.l(64, 8, 64, 70), d.p("M6 92 C16 76 28 72 36 70"), d.p("M94 92 C84 76 72 72 64 70")] },
  // the locker
  { id: "the-locker", name: "The Locker", kind: "locker", face: [50, 52], body: (d) => [d.r(26, 10, 48, 86), d.l(34, 20, 46, 20), d.l(34, 26, 46, 26), d.l(34, 32, 46, 32), d.l(68, 52, 68, 64)] },
  // the 7 days of the week
  { id: "monday", name: "Monday", kind: "day", face: [50, 60], body: calendar(1) },
  { id: "tuesday", name: "Tuesday", kind: "day", face: [50, 60], body: calendar(2) },
  { id: "wednesday", name: "Wednesday", kind: "day", face: [50, 60], body: calendar(3) },
  { id: "thursday", name: "Thursday", kind: "day", face: [50, 60], body: calendar(4) },
  { id: "friday", name: "Friday", kind: "day", face: [50, 60], body: calendar(5) },
  { id: "saturday", name: "Saturday", kind: "day", face: [50, 60], body: calendar(6) },
  { id: "sunday", name: "Sunday", kind: "day", face: [50, 60], body: calendar(7) },
] as const satisfies readonly Def[];

export type CharacterId = (typeof DEFS)[number]["id"];
export const CAST: { id: CharacterId; name: string; kind: Kind }[] = DEFS.map(({ id, name, kind }) => ({ id, name, kind }));

const dot = (d: Pen, x: number, y: number, size = 5) => d.c(x, y, size, { fill: INK, fillStyle: "solid", roughness: 0.4 });

// Expression (eyes + mouth) around the face anchor, plus one accessory per role.
function face(d: Pen, [x, y]: readonly [number, number], role?: Role): Drawable[] {
  const eyes = [dot(d, x - 6, y), dot(d, x + 6, y)];
  const lineEyes = [d.l(x - 9, y, x - 3, y), d.l(x + 3, y, x + 9, y)];
  switch (role) {
    case undefined:
      return [...eyes, d.p(`M${x - 5} ${y + 7} Q${x} ${y + 11} ${x + 5} ${y + 7}`)];
    case "clingy": // heart
      return [...eyes, d.p(`M${x - 7} ${y + 6} Q${x} ${y + 15} ${x + 7} ${y + 6}`),
        d.p("M86 9 C82 3 75 7 79 13 L86 20 L93 13 C97 7 90 3 86 9", { stroke: RED })];
    case "ex": // tear
      return [d.p(`M${x - 9} ${y} Q${x - 6} ${y + 3} ${x - 3} ${y}`), d.p(`M${x + 3} ${y} Q${x + 6} ${y + 3} ${x + 9} ${y}`),
        d.p(`M${x - 5} ${y + 10} Q${x} ${y + 6} ${x + 5} ${y + 10}`),
        d.p(`M${x - 7} ${y + 4} Q${x - 10} ${y + 10} ${x - 7} ${y + 12} Q${x - 4} ${y + 10} ${x - 7} ${y + 4}`, { stroke: BLUE })];
    case "forgotten": // cobweb in the corner
      return [...eyes, d.l(x - 4, y + 8, x + 4, y + 8),
        ...["M2 2 L24 4", "M2 2 L17 17", "M2 2 L4 24", "M12 3 Q10 10 3 12", "M22 4 Q17 17 4 22"].map((w) => d.p(w, { stroke: GREY, strokeWidth: 1 }))];
    case "noir": // fedora
      return [...lineEyes, d.l(x - 2, y + 8, x + 6, y + 6),
        d.l(x - 17, y - 6, x + 17, y - 6),
        d.p(`M${x - 10} ${y - 6} L${x - 8} ${y - 17} L${x + 8} ${y - 17} L${x + 10} ${y - 6} Z`, { fill: INK, fillStyle: "hachure", hachureGap: 3 })];
    case "passive-aggressive": // raised brows + angry vein
      return [...eyes, d.l(x - 10, y - 7, x - 3, y - 4), d.l(x + 10, y - 7, x + 3, y - 4), d.l(x - 6, y + 8, x + 6, y + 8),
        d.p("M80 6 Q84 11 80 16", { stroke: RED }), d.p("M93 6 Q89 11 93 16", { stroke: RED }),
        d.p("M81 4 Q86 9 91 4", { stroke: RED }), d.p("M81 18 Q86 13 91 18", { stroke: RED })];
    case "exhausted": // sweat drops
      return [...lineEyes, d.p(`M${x - 6} ${y + 8} Q${x - 3} ${y + 5} ${x} ${y + 8} Q${x + 3} ${y + 11} ${x + 6} ${y + 8}`),
        d.p("M80 4 Q84 10 80 14 Q76 10 80 4", { stroke: BLUE }), d.p("M90 14 Q94 20 90 24 Q86 20 90 14", { stroke: BLUE })];
    case "needy": // big eyes + speech bubble with a question mark
      return [d.c(x - 6, y, 9), d.c(x + 6, y, 9), dot(d, x - 5, y + 1, 3), dot(d, x + 7, y + 1, 3), d.c(x, y + 10, 5),
        d.e(86, 12, 22, 18, { stroke: RED }), d.p("M83 9 Q86 4 89 9 Q89 12 86 13 L86 15", { stroke: RED }), dot(d, 86, 18, 2)];
  }
}

// FNV-1a: a stable rough.js seed per character, so the art never changes between renders.
const seedOf = (s: string) => [...s].reduce((h, ch) => Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0, 2166136261) % 2 ** 31 || 1;

const generator = rough.generator();
const pen = (base: Options): Pen => ({
  l: (x1, y1, x2, y2, o) => generator.line(x1, y1, x2, y2, { ...base, ...o }),
  r: (x, y, w, h, o) => generator.rectangle(x, y, w, h, { ...base, ...o }),
  c: (x, y, dia, o) => generator.circle(x, y, dia, { ...base, ...o }),
  e: (x, y, w, h, o) => generator.ellipse(x, y, w, h, { ...base, ...o }),
  p: (d, o) => generator.path(d, { ...base, ...o }),
});

const DEF_BY_ID = new Map<string, Def>(DEFS.map((d) => [d.id, d]));

/** SVG string for a character; pass the role (papel) to get its expression and accessory. */
export function characterSvg(id: CharacterId, role?: Role): string {
  const def = DEF_BY_ID.get(id);
  if (!def) throw new Error(`unknown character: ${id}`);
  const seed = seedOf(id);
  const shapes = [
    ...def.body(pen({ stroke: INK, strokeWidth: 2.2, roughness: 1.4, bowing: 1.2, seed })),
    ...face(pen({ stroke: INK, strokeWidth: 1.8, roughness: 0.5, seed }), def.face, role),
  ];
  const paths = shapes
    .flatMap((s) => generator.toPaths(s))
    .map((p) => `<path d="${p.d}" stroke="${p.stroke}" stroke-width="${p.strokeWidth}" fill="${p.fill ?? "none"}" stroke-linecap="round" stroke-linejoin="round"/>`);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100" height="100">${paths.join("")}</svg>`;
}

/** Character id → SVG (neutral face, no role accessory), for the escalação and the cards. */
export const CAST_SVG = Object.fromEntries(CAST.map(({ id }) => [id, characterSvg(id)])) as Record<CharacterId, string>;
