import { and, count, eq, sql } from "drizzle-orm";
import { CAST, type Role } from "@/cast/art";
import type { Casting } from "@/cast/casting";
import { db } from "@/db";
import { entries } from "@/db/schema";
import { MAX_PER_DAY } from "@/lib/days";
import { exerciseName, type Facts } from "@/facts/facts";

// Escritor: turns one casting (fact + character + role) into an entry or a recado.
// Rules from VOICE.md (prototype/diario-equipamento): the exact number, ≤45 words, "you", English, never the body.
// The LLM only ever sees the one fact (promptFact: no workout titles or custom exercise names); if it can't get it right in 3 tries, the character's ready-made text is used.

export type Kind = "entry" | "note";
export type Llm = (prompt: { system: string; user: string }) => Promise<string>;
export type Written = { casting: Casting; kind: Kind; text: string; source: "llm" | "fallback" };

export const ENTRY_MAX_WORDS = 45;
// Past this the 1:1 card's handwriting drops under MIN_SIZE (78 px; ~180 characters fit, src/cards/card.tsx).
export const ENTRY_MAX_CHARS = 170;
export const NOTE_MAX_CHARS = 110;
const ATTEMPTS = 3;
const OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions";
const DEFAULT_MODEL = "anthropic/claude-sonnet-5.5";

const VOICES: Record<Role, string> = {
  clingy: "a clingy partner who can't let go",
  ex: "a hurt ex who saw you leave for someone else",
  forgotten: "an obituary, full of longing for someone who stopped coming",
  noir: "a hard-boiled noir narrator",
  "passive-aggressive": "passive-aggressive, everything is fine, really",
  exhausted: "an exhausted, overworked employee",
  needy: "invisible and needy, nobody ever asks how it's doing",
};

const name = (c: Casting) => CAST.find((x) => x.id === c.character)!.name;

/** The number the text must cite, as digits. Every casting type has one. */
export function keyNumber({ type }: Casting, f: Facts): string {
  const n = {
    crutch: () => f.crutch!.workouts,
    swapped: () => f.swapped!.sessions,
    abandoned: () => f.abandoned!.daysSince,
    longestGap: () => f.longestGap!.days,
    weekdays: () => f.weekdays!.top.count,
    topMuscle: () => f.muscles!.top.sets,
    bottomMuscle: () => f.muscles!.bottom.sets,
    frozenLoad: () => f.frozenLoad!.sessions,
    warmup: () => f.warmup!.workoutsWithoutWarmup,
    durationPerSet: () => f.durationPerSet!.secondsPerSet,
    title: () => f.title!.mostCommon.count,
  }[type]();
  return String(n);
}

// Appearance, weight and body composition are off limits: the joke is about training behaviour.
const BODY = /\b(body|bodies|fat|belly|gut|skinny|thin|physique|bmi|chubby|overweight|ripped|shredded|jacked|calories|appearance|waist|spine|skin|(lose|losing|lost|gain|gaining|gained) weight)\b/i;
// Hevy has no gender (#21): the lifter is always "you". A name from the fact passes ("King Deadlift", "Man Maker"),
// only where the text quotes that name: "Man, you…" in a Man Maker workout is still caught.
const GENDERED = /\b(he|she|him|his|her|hers|himself|herself|m[ae]n|wom[ae]n|gentlem[ae]n|guys?|girls?|boys?|lady|ladies|dames?|dudes?|bros?|sirs?|madams?|ma'am|gals?|kings?(?!-size)|queens?(?!-size)|fellas?|fellows?|lads?|lass(es|ie)?|misters?|mrs?(?!\.?\s*olympia)|(?<!\d\s?)ms|bruh|bruv|brah|dolls?|dollface|broski|brosef|sis|sisters?|brothers?|babes?|dads?|moms?)\b/gi;
const numbers = (s: string) => (s.replace(/(\d),(?=\d{3}\b)/g, "$1").match(/\d+(\.\d+)?/g) ?? []).map(Number);
const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
// Capitalised only, so "may" and "march" as verbs pass. Plurals ("Mondays") count.
const CALENDAR = new RegExp(`\\b(${[...DAYS, ...MONTHS].join("|")})s?\\b`, "g");
// "one" is left out: it's mostly a pronoun ("no one", "the one").
const WORD_NUMBERS: Record<string, number> = Object.fromEntries(
  [..."two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty".split(" ").map((w, i) => [w, i + 2]),
   ..."thirty forty fifty sixty seventy eighty ninety".split(" ").map((w, i) => [w, 30 + i * 10]),
   ["dozen", 12], ["hundred", 100], ["thousand", 1000]],
);
// Time of day and weather: made up unless the fact says so (a workout titled "Morning Push").
const SCENERY = /\b(morning|afternoon|evening|tonight|night|midnight|dawn|dusk|rain|rained|raining|rainy|snow|snowed|snowing|storm|stormy|sunny|weather)\b/gi;
const WORD_NUMBER = new RegExp(`\\b(${Object.keys(WORD_NUMBERS).join("|")})\\b`, "gi");

const strings = (v: unknown): string[] =>
  typeof v === "string" ? [v] : v && typeof v === "object" ? Object.values(v).flatMap(strings) : [];

/** True when text[at, at+length) sits inside a quote of one of the fact's strings (an exercise or workout name). */
function inFactName(text: string, at: number, length: number, fact: unknown): boolean {
  const lower = text.toLowerCase();
  return strings(fact).some((s) => {
    const name = s.toLowerCase();
    if (!name.trim()) return false;
    for (let i = lower.indexOf(name); i !== -1 && i <= at; i = lower.indexOf(name, i + 1)) if (at + length <= i + name.length) return true;
    return false;
  });
}

/** Null when the text follows the rules, else the reason (fed back to the LLM on retry). `fact`: every number in the text must come from it. */
export function checkText(text: string, number: string, kind: Kind, fact?: unknown): string | null {
  const factWords = new Set(fact === undefined ? [] : JSON.stringify(fact).toLowerCase().match(/[a-z]+/g));
  const plain = text.replace(/(\d),(?=\d{3}\b)/g, "$1");
  if (!new RegExp(`(?<![\\d.])${number}(?!\\d|\\.\\d)`).test(plain)) return `it must contain the number ${number}, in digits`;
  if (fact !== undefined) {
    const json = JSON.stringify(fact);
    const allowed = new Set([...numbers(json), Number(number)]);
    const invented = numbers(text).filter((n) => !allowed.has(n));
    if (invented.length) return `it uses numbers that are not in the fact (${invented.join(", ")})`;
    const spelled = [...text.matchAll(WORD_NUMBER)].map((m) => m[0]).filter((w) => !allowed.has(WORD_NUMBERS[w.toLowerCase()]));
    if (spelled.length) return `it spells out numbers that are not in the fact (${spelled.join(", ")}); write only the fact's numbers, in digits`;
    // A month in an ISO date of the fact ("2026-06-01") is fair game; a weekday isn't spelled anywhere, so it must be literal.
    const months = new Set([...json.matchAll(/\d{4}-(\d{2})-\d{2}/g)].map((m) => MONTHS[Number(m[1]) - 1]));
    const calendar = [...text.matchAll(CALENDAR)].map((m) => m[1]).filter((w) => !json.includes(w) && !months.has(w));
    if (calendar.length) return `it names days or months that are not in the fact (${calendar.join(", ")})`;
    const scenery = [...text.matchAll(SCENERY)].map((m) => m[0]).filter((w) => !factWords.has(w.toLowerCase()));
    if (scenery.length) return `it invents a time of day or weather (${scenery.join(", ")}) that is not in the fact`;
  }
  if (kind === "entry" && text.trim().split(/\s+/).length > ENTRY_MAX_WORDS) return `it must be at most ${ENTRY_MAX_WORDS} words`;
  if (kind === "entry" && text.length > ENTRY_MAX_CHARS) return `it must be at most ${ENTRY_MAX_CHARS} characters`;
  if (kind === "note" && text.length > NOTE_MAX_CHARS) return `it must be at most ${NOTE_MAX_CHARS} characters`;
  if (BODY.test(text)) return "it must never mention the body, weight or appearance";
  const gendered = [...text.matchAll(GENDERED)].filter((m) => !inFactName(text, m.index, m[0].length, fact));
  if (!/\byou/i.test(text) || gendered.length) return 'it must speak to the lifter as "you", with no gendered words';
  return null;
}

/**
 * The fact as the LLM sees it: numbers, dates and standard exercise names only. Workout titles and the names of
 * the lifter's own (custom) exercises are free text they typed, so they never leave (privacy page: "only short facts").
 */
export function promptFact({ fact }: Casting, f: Facts): unknown {
  const ex = (title: string) => (f.customExercises.includes(title) ? "a custom exercise" : exerciseName(title));
  const p = {
    crutch: () => f.crutch && { title: ex(f.crutch.title), workouts: f.crutch.workouts, totalWorkouts: f.crutch.totalWorkouts },
    abandoned: () => f.abandoned && { ...f.abandoned, templateId: undefined, title: ex(f.abandoned.title) },
    swapped: () => f.swapped && { ...f.swapped, from: ex(f.swapped.from), to: ex(f.swapped.to) },
    frozenLoad: () => f.frozenLoad && { ...f.frozenLoad, templateId: undefined, title: ex(f.frozenLoad.title) },
    durationPerSet: () => f.durationPerSet && { minutes: f.durationPerSet.minutes, sets: f.durationPerSet.sets, secondsPerSet: f.durationPerSet.secondsPerSet },
    title: () => f.title && { mostCommon: { count: f.title.mostCommon.count }, totalWorkouts: f.title.totalWorkouts },
    longestGap: () => f.longestGap,
    weekdays: () => f.weekdays,
    muscles: () => f.muscles,
    warmup: () => f.warmup,
  }[fact]();
  return JSON.parse(JSON.stringify(p)); // drops the undefined keys
}

// Hevy titles can be ~100 chars; clip at a word so the recado fits NOTE_MAX_CHARS and the entry the word limit.
export function clip(t: string, max = 40): string {
  if (t.length <= max) return t;
  let head = "";
  // Whole graphemes only, so an emoji is never split into a lone surrogate.
  for (const { segment } of new Intl.Segmenter().segment(t)) {
    if (head.length + segment.length > max) break;
    head += segment;
  }
  // The cut fell on a space: the last word is whole, keep it.
  return `${/\s/.test(t[head.length]) ? head.trimEnd() : head.replace(/\s+\S*$/, "")}…`;
}

/** The character's ready-made text, used when the LLM fails or there's no key. */
export function fallbackText(c: Casting, f: Facts, kind: Kind): string {
  const n = keyNumber(c, f);
  const me = name(c);
  const t: Record<Casting["type"], () => [entry: string, note: string]> = {
    crutch: () => [
      `${n} of your ${f.crutch!.totalWorkouts} workouts had me in them. ${clip(exerciseName(f.crutch!.title))}. You call it routine. I call it us. Don't you dare try something new.`,
      `${n} workouts together. You're coming back today, right?`,
    ],
    swapped: () => [
      `${n} sessions we had, you and me. Then you met ${clip(exerciseName(f.swapped!.to))}. You didn't even say goodbye. I hope you're happy. I'm not.`,
      `${n} sessions, and you left me. I'm still here.`,
    ],
    abandoned: () => [
      `${n} days since you last did ${clip(exerciseName(f.abandoned!.title))} with me. ${f.abandoned!.workouts} times you came back. Then nothing. If anyone asks, tell them I was good to you.`,
      `${n} days. Still here. Still waiting for you.`,
    ],
    longestGap: () => [
      `${n} days. That's how long you walked out and left me in the dark. When you came back, you didn't explain. They never do.`,
      `${n} days, the last time you vanished. I'm watching the door.`,
    ],
    weekdays: () => {
      const day = f.weekdays!.top.day + (n === "1" ? "" : "s");
      return me === f.weekdays!.top.day
        ? [`${n} ${day}. You keep showing up. The other days have noticed. I told them it's nothing. It's something.`, `${n} ${day} so far. See you today?`]
        : [`REMINDER: I exist. You've shown up on ${n} ${day}. ${me} says hi. ${me} is fine.`, `${n} ${day} for you. ${me} is fine. Really.`];
    },
    topMuscle: () => [
      `${n} sets. Out of ${f.muscles!.totalSets}. You didn't ask if I had other plans. I didn't ask for this. I'm a muscle, not a career.`,
      `${n} sets. Could you let someone else go first today?`,
    ],
    bottomMuscle: () => [
      `${n} sets. Out of ${f.muscles!.totalSets}. I hold up every single thing you lift and you have never once asked how I'm doing.`,
      `${n} sets. Just saying hi. You never do.`,
    ],
    frozenLoad: () => [
      `${f.frozenLoad!.weightKg} kg for ${f.frozenLoad!.reps}. ${n} sessions in a row. Same ${clip(exerciseName(f.frozenLoad!.title))}. I'm not saying you should add a plate. I'm just saying you could.`,
      `${n} sessions at ${f.frozenLoad!.weightKg} kg. Are you feeling brave today?`,
    ],
    warmup: () => [
      `${n} of your ${f.warmup!.workouts} workouts started cold. No warm-up. Straight in. I'm not complaining. I'm just keeping count.`,
      `${n} cold start${n === "1" ? "" : "s"}. Would you warm up today? For me?`,
    ],
    durationPerSet: () => [
      `${f.durationPerSet!.minutes} minutes for ${f.durationPerSet!.sets} sets. ${n} seconds per set. I saw you on your phone. I'm a locker. I see everything.`,
      `${n} seconds per set. I know what you were doing.`,
    ],
    title: () => [
      `"${clip(f.title!.mostCommon.title)}". ${n} times. I keep your stuff, I don't judge. But you could call it something else. Just once.`,
      `"${clip(f.title!.mostCommon.title)}", ${n} times. You could surprise me.`,
    ],
  };
  return t[c.type]()[kind === "entry" ? 0 : 1];
}

const SYSTEM = `You write one short diary line in the voice of a gym character (equipment, a muscle, the locker or a day of the week) about the lifter who trains there.
Rules:
- Use the one fact given, with its exact number written in digits. Every number you write must come from the fact, and never spell numbers out in words.
- Never invent anything the fact doesn't say: no day of the week, date, month, time of day, weather (rain, snow, the cold), place, other people or events. Only name a day or month if the fact contains it.
- Entry: at most ${ENTRY_MAX_WORDS} words and ${ENTRY_MAX_CHARS} characters, ending with a twist (the last sentence changes the meaning). Note (recado): one notification line, at most ${NOTE_MAX_CHARS} characters.
- Specific beats adjectives: counts, dates, exercise names.
- Never talk about appearance, weight, the body or body composition. The joke is about training behaviour.
- Speak to the lifter in second person ("you"). Never "he", "she" or gendered words (man, woman, guy, girl, dame).
- English. Reply with the text only, no quotes.
Examples of tone:
- Hurt ex: "11 sessions we had. Then I saw you across the room. With the cable. You didn't even look back."
- Noir: "66 days. You walked out and didn't come back. When you finally showed up again, you didn't explain. They never do."
- Passive-aggressive: "REMINDER: the gym is open on Saturdays. You've come 27 Mondays and 4 Saturdays. Saturday says hi. Saturday is fine."
- Exhausted: "234 sets. More than chest. More than arms. I didn't ask for this. I'm a core, not a career."
- Needy: "3 sets in 14 months. Out of 1,400. I hold every single weight you lift and you have never once asked how I'm doing."`;

function prompt(c: Casting, f: Facts, kind: Kind, n: string, rejected?: { text: string; reason: string }) {
  const user = [
    `character: ${name(c)}`,
    `voice: ${VOICES[c.role]}`,
    `kind: ${kind}`,
    `fact (${c.type}): ${JSON.stringify(promptFact(c, f))}`,
    `The text must contain the number ${n} in digits.`,
    rejected && `Your previous attempt was rejected because ${rejected.reason}: "${rejected.text}"`,
  ];
  return { system: SYSTEM, user: user.filter(Boolean).join("\n") };
}

/** Writes one entry or recado. `llm` null (no key) goes straight to the ready-made text. */
export async function write(c: Casting, f: Facts, kind: Kind, llm: Llm | null = openRouterLlm()): Promise<Written> {
  const n = keyNumber(c, f);
  let rejected: { text: string; reason: string } | undefined;
  for (let i = 0; llm && i < ATTEMPTS; i++) {
    try {
      const text = (await llm(prompt(c, f, kind, n, rejected))).trim().replace(/^"([\s\S]*)"$/, "$1");
      const reason = checkText(text, n, kind, promptFact(c, f));
      if (!reason) return { casting: c, kind, text, source: "llm" };
      rejected = { text, reason };
    } catch (err) {
      console.error("writer: LLM failed", err instanceof Error ? err.message : err);
      break;
    }
  }
  return { casting: c, kind, text: fallbackText(c, f, kind), source: "fallback" };
}

export const writeAll = (castings: Casting[], f: Facts, kind: Kind, llm: Llm | null = openRouterLlm()) =>
  Promise.all(castings.map((c) => write(c, f, kind, llm)));

/** OpenRouter chat completion; null without a key. data_collection "deny": only providers that don't store or train on prompts. */
export function openRouterLlm(key = process.env.OPENROUTER_API_KEY, model = process.env.OPENROUTER_MODEL): Llm | null {
  if (!key) return null;
  return async ({ system, user }) => {
    const res = await fetch(OPENROUTER_URL, {
      method: "POST",
      headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
      body: JSON.stringify({
        model: model || DEFAULT_MODEL,
        messages: [{ role: "system", content: system }, { role: "user", content: user }],
        provider: { data_collection: "deny" },
        // Sonnet 5.5 can't turn reasoning off; keep it short and leave room so thinking doesn't eat the whole answer.
        reasoning: { effort: "low" },
        max_tokens: 2000,
      }),
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) throw new Error(`OpenRouter ${res.status}`);
    const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    return (data.choices?.[0]?.message?.content ?? "").trim();
  };
}

/**
 * Saves the texts on the lifter's diary `day` ("YYYY-MM-DD" in their zone, src/lib/days.ts). Returns their ids, or []
 * when they don't fit: the day would pass `max` notes of any kind (MAX_PER_DAY), or the workout already has its page.
 * Checked under a lock on lifter+day, so two writers racing for the same day (a retry while the first run is still
 * writing, a webhook and a recado) never both get in.
 */
export async function saveWritings(
  lifterId: string,
  written: Written[],
  { day, workoutId, demo, max = MAX_PER_DAY }: { day: string; workoutId?: string; demo?: boolean; max?: number },
): Promise<string[]> {
  if (!written.length) return [];
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`${lifterId}/${day}`}))`);
    const mine = eq(entries.lifterId, lifterId);
    const [{ n }] = await tx.select({ n: count() }).from(entries).where(and(mine, eq(entries.day, day)));
    if (n + written.length > max) return [];
    if (workoutId && (await tx.select({ id: entries.id }).from(entries).where(and(mine, eq(entries.workoutId, workoutId))).limit(1)).length) return [];
    const rows = await tx
      .insert(entries)
      .values(written.map(({ casting: { fact, type, character, role }, kind, text, source }) => ({ lifterId, kind, fact, type, character, role, text, source, workoutId, demo, day })))
      .returning({ id: entries.id });
    return rows.map((r) => r.id);
  });
}
