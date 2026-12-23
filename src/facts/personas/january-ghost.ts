import { sets, templates, workout } from "./build";

// January Ghost: 8 workouts in January, then vanished; came back twice and swapped squats for leg press.
const january = ["2026-01-02", "2026-01-05", "2026-01-07", "2026-01-09", "2026-01-12", "2026-01-14", "2026-01-16", "2026-01-19"];

export const januaryGhost = {
  now: new Date("2026-12-20T12:00:00Z"),
  templates,
  workouts: [
    ...january.map((day, i) =>
      workout(`jg-${i}`, "New Year New Me", `${day}T07:00:00Z`, 60, [
        ["D04AC939", [["warmup", 40, 10], ...sets(3, "normal", 60 + i * 2.5, 8)]],
        ["6A6C31A5", sets(2, "normal", 40 + i * 2.5, 10)],
      ]),
    ),
    workout("jg-8", "Back at it", "2026-06-01T07:00:00Z", 50, [
      ["C7973E0E", sets(3, "normal", 120, 10)],
      ["6A6C31A5", sets(3, "normal", 45, 10)],
    ]),
    workout("jg-9", "Back at it", "2026-12-10T07:00:00Z", 50, [
      ["C7973E0E", sets(3, "normal", 120, 10)],
      ["6A6C31A5", sets(3, "normal", 45, 10)],
    ]),
  ],
};
