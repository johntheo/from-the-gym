import { sets, templates, workout } from "./build";

// Bench Bro: every Monday, same chest day, same 100 kg bench, no legs, no warm-up.
const mondays = ["2026-10-19", "2026-10-26", "2026-11-02", "2026-11-09", "2026-11-16", "2026-11-23", "2026-11-30", "2026-12-07", "2026-12-14"];

export const benchBro = {
  now: new Date("2026-12-20T12:00:00Z"),
  templates,
  workouts: mondays.map((day, i) =>
    workout(`bb-${i}`, "Chest Day", `${day}T18:00:00Z`, 75, [
      ["79D0BB3A", sets(4, "normal", 100, 5)],
      ["12017185", sets(3, "normal", 20, 12)],
      ["94B7239B", sets(3, "normal", 30, 12)],
    ]),
  ),
};
