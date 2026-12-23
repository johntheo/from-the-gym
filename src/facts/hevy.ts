// Subset of the Hevy API types (https://developers.hevy.com/openapi.json) the facts engine reads.
// Fields like notes, description and rpe exist in the API but are left out on purpose (SPEC: Fatos).

export type MuscleGroup =
  | "abdominals" | "shoulders" | "biceps" | "triceps" | "forearms" | "quadriceps"
  | "hamstrings" | "calves" | "glutes" | "abductors" | "adductors" | "lats"
  | "upper_back" | "traps" | "lower_back" | "chest" | "cardio" | "neck"
  | "full_body" | "other";

export type EquipmentCategory =
  | "none" | "barbell" | "dumbbell" | "kettlebell" | "machine" | "plate"
  | "resistance_band" | "suspension" | "other";

export type HevySet = {
  index: number;
  type: "normal" | "warmup" | "dropset" | "failure";
  weight_kg: number | null;
  reps: number | null;
  distance_meters: number | null;
  duration_seconds: number | null;
};

export type HevyExercise = {
  index: number;
  title: string;
  exercise_template_id: string;
  superset_id: number | null;
  sets: HevySet[];
};

export type HevyWorkout = {
  id: string;
  title: string;
  routine_id: string | null;
  start_time: string;
  end_time: string;
  updated_at: string;
  created_at: string;
  exercises: HevyExercise[];
};

export type HevyExerciseTemplate = {
  id: string;
  title: string;
  type: string;
  primary_muscle_group: MuscleGroup;
  secondary_muscle_groups: MuscleGroup[];
  equipment: EquipmentCategory;
  is_custom: boolean;
};
