import type { HevyExerciseTemplate, HevySet, HevyWorkout } from "../hevy";

// Shared exercise templates, shaped like GET /v1/exercise_templates items.
const t = (id: string, title: string, primary: HevyExerciseTemplate["primary_muscle_group"], equipment: HevyExerciseTemplate["equipment"]): HevyExerciseTemplate => ({
  id, title, type: "weight_reps", primary_muscle_group: primary, secondary_muscle_groups: [], equipment, is_custom: false,
});

export const templates: HevyExerciseTemplate[] = [
  t("79D0BB3A", "Bench Press (Barbell)", "chest", "barbell"),
  t("12017185", "Cable Fly Crossovers", "chest", "machine"),
  t("94B7239B", "Triceps Pushdown", "triceps", "machine"),
  t("D04AC939", "Squat (Barbell)", "quadriceps", "barbell"),
  t("C7973E0E", "Leg Press (Machine)", "quadriceps", "machine"),
  t("6A6C31A5", "Lat Pulldown (Cable)", "lats", "machine"),
  t("F1E57334", "Bicep Curl (Dumbbell)", "biceps", "dumbbell"),
];

const titles = new Map(templates.map((x) => [x.id, x.title]));

type SetSpec = [type: HevySet["type"], weightKg: number, reps: number];

// Builds a workout in the GET /v1/workouts shape. Notes, description and RPE stay empty on purpose.
export function workout(id: string, title: string, start: string, minutes: number, exercises: [templateId: string, sets: SetSpec[]][]): HevyWorkout {
  const end = new Date(Date.parse(start) + minutes * 60_000).toISOString();
  return {
    id, title, routine_id: null, start_time: start, end_time: end, updated_at: end, created_at: end,
    exercises: exercises.map(([templateId, sets], index) => ({
      index, title: titles.get(templateId) ?? templateId, exercise_template_id: templateId, superset_id: null,
      sets: sets.map(([type, weight_kg, reps], i) => ({ index: i, type, weight_kg, reps, distance_meters: null, duration_seconds: null })),
    })),
  };
}

export const sets = (n: number, type: HevySet["type"], weightKg: number, reps: number): SetSpec[] =>
  Array.from({ length: n }, () => [type, weightKg, reps]);
