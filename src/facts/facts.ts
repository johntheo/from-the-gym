import type { HevyExerciseTemplate, HevySet, HevyWorkout, MuscleGroup } from "./hevy";

// Pure functions: Hevy workouts + exercise templates in, facts out. No DB, no network.
// Every fact is null when the history can't back it up with a real number.

export type FactsInput = {
  workouts: HevyWorkout[];
  templates: HevyExerciseTemplate[];
  now: Date;
  /** IANA zone for weekdays; Hevy sends start_time in UTC and has no user zone. */
  timeZone?: string;
};

const DAY_MS = 86_400_000;
const MIN_HISTORY = 3; // workouts (or sessions) before a pattern counts as one
const ABANDONED_AFTER_DAYS = 42;
const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] as const;
// The 17 muscle characters: the MuscleGroup enum minus cardio, full_body and other.
const MUSCLES: MuscleGroup[] = [
  "abdominals", "shoulders", "biceps", "triceps", "forearms", "quadriceps", "hamstrings", "calves", "glutes",
  "abductors", "adductors", "lats", "upper_back", "traps", "lower_back", "chest", "neck",
];

const chronological = (workouts: HevyWorkout[]) => [...workouts].sort((a, b) => Date.parse(a.start_time) - Date.parse(b.start_time));
const isWorkSet = (s: HevySet) => s.type !== "warmup";
const setCount = (w: HevyWorkout) => w.exercises.reduce((n, e) => n + e.sets.length, 0);

type ExerciseHistory = { templateId: string; title: string; workouts: HevyWorkout[]; sets: number };

// One entry per exercise template, workouts in chronological order (each workout counted once).
function byExercise(workouts: HevyWorkout[]): ExerciseHistory[] {
  const map = new Map<string, ExerciseHistory>();
  for (const w of chronological(workouts)) {
    for (const e of w.exercises) {
      const h = map.get(e.exercise_template_id) ?? { templateId: e.exercise_template_id, title: e.title, workouts: [], sets: 0 };
      if (h.workouts.at(-1) !== w) h.workouts.push(w);
      h.sets += e.sets.length;
      map.set(e.exercise_template_id, h);
    }
  }
  return [...map.values()];
}

/** Exercício-muleta: the exercise present in the most workouts (ties: more sets). */
export function crutch(workouts: HevyWorkout[]) {
  if (workouts.length < MIN_HISTORY) return null;
  const best = byExercise(workouts).sort((a, b) => b.workouts.length - a.workouts.length || b.sets - a.sets)[0];
  if (!best) return null; // workouts logged with no exercises
  return { templateId: best.templateId, title: best.title, workouts: best.workouts.length, totalWorkouts: workouts.length };
}

/** Exercício abandonado: done at least 3 times, not seen in the last 6 weeks. */
export function abandoned(workouts: HevyWorkout[], now: Date) {
  const candidates = byExercise(workouts)
    .filter((h) => h.workouts.length >= MIN_HISTORY)
    .map((h) => ({ h, last: h.workouts.at(-1)!.start_time }))
    .filter(({ last }) => now.getTime() - Date.parse(last) > ABANDONED_AFTER_DAYS * DAY_MS)
    .sort((a, b) => b.h.workouts.length - a.h.workouts.length);
  if (!candidates.length) return null;
  const { h, last } = candidates[0];
  return { templateId: h.templateId, title: h.title, workouts: h.workouts.length, lastDone: last, daysSince: Math.floor((now.getTime() - Date.parse(last)) / DAY_MS) };
}

/** Exercício trocado: a same-muscle exercise that only shows up after the old one (done 3+ times) stopped. `sessions`: times the old one was done. */
export function swapped(workouts: HevyWorkout[], templates: HevyExerciseTemplate[]) {
  const muscle = new Map(templates.map((t) => [t.id, t.primary_muscle_group]));
  const history = byExercise(workouts).sort((a, b) => b.workouts.length - a.workouts.length);
  for (const old of history.filter((h) => h.workouts.length >= MIN_HISTORY)) {
    const m = muscle.get(old.templateId);
    const lastOld = Date.parse(old.workouts.at(-1)!.start_time);
    const next = history.find((h) => h !== old && m && muscle.get(h.templateId) === m && Date.parse(h.workouts[0].start_time) > lastOld);
    if (next && m) return { from: old.title, to: next.title, muscle: m, sessions: old.workouts.length };
  }
  return null;
}

/** Maior sumiço: the longest stretch between two consecutive workouts. */
export function longestGap(workouts: HevyWorkout[]) {
  if (workouts.length < MIN_HISTORY) return null;
  const sorted = chronological(workouts);
  let best = { days: -1, from: "", to: "" };
  for (let i = 1; i < sorted.length; i++) {
    const days = Math.floor((Date.parse(sorted[i].start_time) - Date.parse(sorted[i - 1].start_time)) / DAY_MS);
    if (days > best.days) best = { days, from: sorted[i - 1].start_time, to: sorted[i].start_time };
  }
  return best;
}

/** Treinos por dia da semana, in the lifter's time zone. */
export function weekdays(workouts: HevyWorkout[], timeZone = "UTC") {
  if (!workouts.length) return null;
  const fmt = new Intl.DateTimeFormat("en-US", { weekday: "long", timeZone });
  const counts = Object.fromEntries(WEEKDAYS.map((d) => [d, 0])) as Record<(typeof WEEKDAYS)[number], number>;
  for (const w of workouts) counts[fmt.format(new Date(w.start_time)) as (typeof WEEKDAYS)[number]]++;
  const top = WEEKDAYS.reduce((a, b) => (counts[b] > counts[a] ? b : a));
  return { counts, top: { day: top, count: counts[top] }, zero: WEEKDAYS.filter((d) => counts[d] === 0) };
}

/** Grupo muscular mais e menos treinado, by primary muscle of each work set (warm-ups excluded). */
export function muscles(workouts: HevyWorkout[], templates: HevyExerciseTemplate[]) {
  const muscle = new Map(templates.map((t) => [t.id, t.primary_muscle_group]));
  const sets = new Map<MuscleGroup, number>(MUSCLES.map((m) => [m, 0]));
  for (const w of workouts) {
    for (const e of w.exercises) {
      const m = muscle.get(e.exercise_template_id);
      if (m && sets.has(m)) sets.set(m, sets.get(m)! + e.sets.filter(isWorkSet).length);
    }
  }
  const totalSets = [...sets.values()].reduce((a, b) => a + b, 0);
  if (!totalSets) return null;
  const top = MUSCLES.reduce((a, b) => (sets.get(b)! > sets.get(a)! ? b : a));
  const min = Math.min(...sets.values());
  return { totalSets, top: { muscle: top, sets: sets.get(top)! }, bottom: { muscles: MUSCLES.filter((m) => sets.get(m) === min), sets: min } };
}

/** Duração por série: the workout with the most seconds per logged set. */
export function durationPerSet(workouts: HevyWorkout[]) {
  let best = null;
  for (const w of chronological(workouts)) {
    const sets = setCount(w);
    const ms = Date.parse(w.end_time) - Date.parse(w.start_time);
    if (!sets || ms <= 0) continue;
    const secondsPerSet = Math.round(ms / 1000 / sets);
    if (!best || secondsPerSet > best.secondsPerSet) best = { workoutId: w.id, title: w.title, minutes: Math.round(ms / 60_000), sets, secondsPerSet };
  }
  return best;
}

/** Aquecimento: warm-up sets vs all sets, and workouts with no warm-up at all. */
export function warmup(workouts: HevyWorkout[]) {
  const all = workouts.flatMap((w) => w.exercises.flatMap((e) => e.sets));
  if (!all.length) return null;
  const hasWarmup = (w: HevyWorkout) => w.exercises.some((e) => e.sets.some((s) => s.type === "warmup"));
  return {
    warmupSets: all.filter((s) => s.type === "warmup").length,
    totalSets: all.length,
    workoutsWithoutWarmup: workouts.filter((w) => !hasWarmup(w)).length,
    workouts: workouts.length,
  };
}

/** Carga congelada: same top set (weight × reps) for 3+ sessions in a row. Ties: heavier load. */
export function frozenLoad(workouts: HevyWorkout[]) {
  let best: { templateId: string; title: string; weightKg: number; reps: number; sessions: number } | null = null;
  for (const h of byExercise(workouts)) {
    let run = 0;
    let prev = "";
    for (const w of h.workouts) {
      const top = w.exercises
        .filter((e) => e.exercise_template_id === h.templateId)
        .flatMap((e) => e.sets)
        .filter((s) => isWorkSet(s) && s.weight_kg != null && s.reps != null)
        .sort((a, b) => b.weight_kg! - a.weight_kg! || b.reps! - a.reps!)[0];
      const key = top ? `${top.weight_kg}x${top.reps}` : "";
      run = key && key === prev ? run + 1 : key ? 1 : 0;
      prev = key;
      if (top && run >= MIN_HISTORY && (!best || run > best.sessions || (run === best.sessions && top.weight_kg! > best.weightKg)))
        best = { templateId: h.templateId, title: h.title, weightKg: top.weight_kg!, reps: top.reps!, sessions: run };
    }
  }
  return best;
}

/** Título do treino: the latest one and the most repeated one. */
export function title(workouts: HevyWorkout[]) {
  if (!workouts.length) return null;
  const sorted = chronological(workouts);
  const counts = new Map<string, number>();
  for (const w of sorted) counts.set(w.title, (counts.get(w.title) ?? 0) + 1);
  const [top, count] = [...counts].reduce((a, b) => (b[1] > a[1] ? b : a));
  return { latest: sorted.at(-1)!.title, mostCommon: { title: top, count }, totalWorkouts: workouts.length };
}

// Hevy's equipment suffixes. Only these go: "(100 kg each)" or "(three!)" in a text are the lifter's, and stay.
const EQUIPMENT = /\s*\((?:Barbell|Dumbbells?|Machine|Cable|Smith Machine|Kettlebells?|Band|Resistance Band|Bodyweight|Plate|Suspension|EZ Bar|Trap Bar|Landmine)\)/gi;

/** "Bench Press (Barbell)" → "Bench Press": Hevy's equipment in parentheses reads like a form field. Used by the writer and the cards. */
export const exerciseName = (title: string) => title.replace(EQUIPMENT, "").trim() || title;

export function extractFacts({ workouts, templates, now, timeZone }: FactsInput) {
  return {
    crutch: crutch(workouts),
    abandoned: abandoned(workouts, now),
    swapped: swapped(workouts, templates),
    longestGap: longestGap(workouts),
    weekdays: weekdays(workouts, timeZone),
    muscles: muscles(workouts, templates),
    durationPerSet: durationPerSet(workouts),
    warmup: warmup(workouts),
    frozenLoad: frozenLoad(workouts),
    title: title(workouts),
    /** Names the lifter typed for their own exercises: kept out of the LLM prompt (src/writer). Not a fact on its own. */
    customExercises: templates.filter((t) => t.is_custom).map((t) => t.title),
  };
}

export type Facts = ReturnType<typeof extractFacts>;
