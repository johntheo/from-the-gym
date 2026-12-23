import { sets, templates, workout } from "./build";

// Conta nova: two workouts this week, default Hevy title.
export const newAccount = {
  now: new Date("2026-12-20T12:00:00Z"),
  templates,
  workouts: [
    workout("na-0", "Morning Workout 💪", "2026-12-15T21:00:00Z", 80, [
      ["D04AC939", [["warmup", 20, 10], ...sets(3, "normal", 50, 8)]],
      ["F1E57334", sets(2, "normal", 10, 12)],
    ]),
    workout("na-1", "Morning Workout 💪", "2026-12-18T21:00:00Z", 45, [
      ["79D0BB3A", sets(4, "normal", 40, 10)],
    ]),
  ],
};
