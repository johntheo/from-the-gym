import type { Facts } from "@/facts/facts";
import type { EquipmentCategory, HevyExerciseTemplate } from "@/facts/hevy";
import type { CharacterId, Role } from "./art";

// Escalação: each fact gets a character from the cast and a role (papel) set by the fact type.
// Pure function over extractFacts() output; the art (src/cast/art.ts) is looked up by id later.

export type CastingType =
  | "swapped" | "abandoned" | "crutch" | "longestGap" | "bottomMuscle" | "weekdays"
  | "topMuscle" | "frozenLoad" | "warmup" | "durationPerSet" | "title";

export type Casting = { fact: Exclude<keyof Facts, "customExercises">; type: CastingType; character: CharacterId; role: Role };

// Title keyword first (most specific first), then EquipmentCategory, then the generic machine.
const BY_KEYWORD: [RegExp, CharacterId][] = [
  [/crunch.*machine/i, "the-crunch-machine"],
  [/pulldown/i, "the-lat-pulldown"],
  [/pull ?up|chin ?up/i, "the-pull-up-bar"],
  [/leg press/i, "the-leg-press"],
  [/squat/i, "the-squat-rack"],
  [/bench press/i, "the-flat-bench"],
  [/cable/i, "the-cable-machine"],
  [/treadmill|running/i, "the-treadmill"],
  [/cycling|bike/i, "the-stationary-bike"],
];
const BY_EQUIPMENT: Partial<Record<EquipmentCategory, CharacterId>> = {
  barbell: "the-barbell",
  dumbbell: "the-dumbbell-rack",
  kettlebell: "the-kettlebell",
  plate: "the-weight-plate",
  resistance_band: "the-resistance-band",
  suspension: "the-suspension-trainer",
};

export function equipmentCharacter(exerciseTitle: string, templates: HevyExerciseTemplate[]): CharacterId {
  const keyword = BY_KEYWORD.find(([re]) => re.test(exerciseTitle));
  if (keyword) return keyword[1];
  const equipment = templates.find((t) => t.title === exerciseTitle)?.equipment;
  return (equipment && BY_EQUIPMENT[equipment]) || "the-machine-in-the-corner";
}

// facts.muscles only ever names the 17 muscle characters (cardio, full_body and other are left out there).
const muscle = (m: string) => m as CharacterId;

export function castFacts(facts: Facts, templates: HevyExerciseTemplate[]): Casting[] {
  const eq = (title: string) => equipmentCharacter(title, templates);
  const { crutch, abandoned, swapped, longestGap, weekdays, muscles, durationPerSet, warmup, frozenLoad, title } = facts;
  const castings: (Casting | false | null)[] = [
    swapped && { fact: "swapped", type: "swapped", character: eq(swapped.from), role: "ex" },
    abandoned && { fact: "abandoned", type: "abandoned", character: eq(abandoned.title), role: "forgotten" },
    crutch && { fact: "crutch", type: "crutch", character: eq(crutch.title), role: "clingy" },
    longestGap && { fact: "longestGap", type: "longestGap", character: "the-locker", role: "noir" },
    muscles && { fact: "muscles", type: "bottomMuscle", character: muscle(muscles.bottom.muscles[0]), role: "needy" },
    // The day you never show up is the one with something to say; else the favourite day.
    weekdays && { fact: "weekdays", type: "weekdays", character: (weekdays.zero[0] ?? weekdays.top.day).toLowerCase() as CharacterId, role: "passive-aggressive" },
    muscles && { fact: "muscles", type: "topMuscle", character: muscle(muscles.top.muscle), role: "exhausted" },
    frozenLoad && { fact: "frozenLoad", type: "frozenLoad", character: eq(frozenLoad.title), role: "passive-aggressive" },
    warmup && { fact: "warmup", type: "warmup", character: muscles ? muscle(muscles.top.muscle) : "the-machine-in-the-corner", role: "exhausted" },
    durationPerSet && { fact: "durationPerSet", type: "durationPerSet", character: "the-locker", role: "noir" },
    title && { fact: "title", type: "title", character: "the-locker", role: "noir" },
  ];
  return castings.filter((c): c is Casting => !!c);
}

// Logbook: the first card after connecting. 0 workouts → no bilhetes; 1–3 → at most 2; more → 3.
// Lives here, not in src/logbook (which touches the db), because the client error page renders logbook-view.
export const FEW_WORKOUTS = 3;

/** Logbook: the first 3 castings (in castFacts priority order) with 3 different characters and types. */
export function logbook(castings: Casting[]): Casting[] {
  const picked: Casting[] = [];
  for (const c of castings) {
    if (picked.length === 3) break;
    if (!picked.some((p) => p.character === c.character || p.type === c.type)) picked.push(c);
  }
  return picked;
}
