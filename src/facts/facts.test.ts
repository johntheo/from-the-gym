import { describe, expect, it } from "vitest";
import { extractFacts } from "./facts";
import { benchBro } from "./personas/bench-bro";
import { emptyAccount } from "./personas/empty-account";
import { januaryGhost } from "./personas/january-ghost";
import { newAccount } from "./personas/new-account";

describe("Bench Bro", () => {
  const facts = extractFacts(benchBro);

  it("tem o supino como muleta e carga congelada", () => {
    expect(facts.crutch).toMatchObject({ title: "Bench Press (Barbell)", workouts: 9, totalWorkouts: 9 });
    expect(facts.frozenLoad).toMatchObject({ title: "Bench Press (Barbell)", weightKg: 100, reps: 5, sessions: 9 });
  });

  it("nunca treina perna e nunca aquece", () => {
    expect(facts.muscles).toMatchObject({ totalSets: 90, top: { muscle: "chest", sets: 63 }, bottom: { sets: 0 } });
    expect(facts.muscles?.bottom.muscles).toEqual(expect.arrayContaining(["quadriceps", "hamstrings", "glutes", "calves"]));
    expect(facts.warmup).toEqual({ warmupSets: 0, totalSets: 90, workoutsWithoutWarmup: 9, workouts: 9 });
  });

  it("só treina segunda, sempre o mesmo título", () => {
    expect(facts.weekdays).toMatchObject({ top: { day: "Monday", count: 9 } });
    expect(facts.weekdays?.zero).toEqual(["Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]);
    expect(facts.title).toEqual({ latest: "Chest Day", mostCommon: { title: "Chest Day", count: 9 }, totalWorkouts: 9 });
    expect(facts.longestGap).toMatchObject({ days: 7 });
    expect(facts.durationPerSet).toMatchObject({ title: "Chest Day", minutes: 75, sets: 10, secondsPerSet: 450 });
  });

  it("não abandonou nem trocou nada", () => {
    expect(facts.abandoned).toBeNull();
    expect(facts.swapped).toBeNull();
  });
});

describe("January Ghost", () => {
  const facts = extractFacts(januaryGhost);

  it("abandonou o agachamento e trocou pelo leg press", () => {
    expect(facts.abandoned).toEqual({ templateId: "D04AC939", title: "Squat (Barbell)", workouts: 8, lastDone: "2026-01-19T07:00:00Z", daysSince: 335 });
    expect(facts.swapped).toEqual({ from: "Squat (Barbell)", to: "Leg Press (Machine)", muscle: "quadriceps", sessions: 8 });
  });

  it("sumiu por 192 dias", () => {
    expect(facts.longestGap).toEqual({ days: 192, from: "2026-06-01T07:00:00Z", to: "2026-12-10T07:00:00Z" });
  });

  it("tem muleta, dia preferido, músculo e título", () => {
    expect(facts.crutch).toMatchObject({ title: "Lat Pulldown (Cable)", workouts: 10, totalWorkouts: 10 });
    expect(facts.weekdays).toMatchObject({ top: { day: "Monday", count: 4 }, zero: ["Tuesday", "Saturday", "Sunday"] });
    expect(facts.muscles).toMatchObject({ totalSets: 52, top: { muscle: "quadriceps", sets: 30 }, bottom: { sets: 0 } });
    expect(facts.title).toEqual({ latest: "Back at it", mostCommon: { title: "New Year New Me", count: 8 }, totalWorkouts: 10 });
  });

  it("aquece só em janeiro e não tem carga congelada", () => {
    expect(facts.warmup).toEqual({ warmupSets: 8, totalSets: 60, workoutsWithoutWarmup: 2, workouts: 10 });
    expect(facts.durationPerSet).toMatchObject({ title: "New Year New Me", minutes: 60, sets: 6, secondsPerSet: 600 });
    expect(facts.frozenLoad).toBeNull();
  });
});

describe("conta nova (2 treinos)", () => {
  const facts = extractFacts(newAccount);

  it("gera só os fatos que um treino sustenta", () => {
    expect(facts.title).toEqual({ latest: "Morning Workout 💪", mostCommon: { title: "Morning Workout 💪", count: 2 }, totalWorkouts: 2 });
    expect(facts.durationPerSet).toEqual({ workoutId: "na-0", title: "Morning Workout 💪", minutes: 80, sets: 6, secondsPerSet: 800 });
    expect(facts.warmup).toEqual({ warmupSets: 1, totalSets: 10, workoutsWithoutWarmup: 1, workouts: 2 });
    expect(facts.muscles).toMatchObject({ totalSets: 9, top: { muscle: "chest", sets: 4 } });
    expect(facts.weekdays).toMatchObject({ top: { day: "Tuesday", count: 1 } });
  });

  it("não inventa fatos de histórico", () => {
    expect(facts.crutch).toBeNull();
    expect(facts.abandoned).toBeNull();
    expect(facts.swapped).toBeNull();
    expect(facts.longestGap).toBeNull();
    expect(facts.frozenLoad).toBeNull();
  });

  it("conta o dia da semana no fuso do lifter", () => {
    // 21:00 UTC de terça já é quarta em Tóquio.
    expect(extractFacts({ ...newAccount, timeZone: "Asia/Tokyo" }).weekdays).toMatchObject({ top: { day: "Wednesday", count: 1 } });
  });
});

describe("conta vazia", () => {
  it("não gera nenhum fato", () => {
    const { customExercises, ...facts } = extractFacts(emptyAccount);
    expect(Object.values(facts).every((fact) => fact === null)).toBe(true);
    expect(customExercises).toEqual([]);
  });
});
