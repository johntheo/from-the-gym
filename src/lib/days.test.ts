import { describe, expect, it } from "vitest";
import { byDay, dayHeading, dayKey, firstDays, MAX_PER_DAY, writingAbout } from "./days";

describe("dayKey", () => {
  it("é o dia no fuso do lifter", () => {
    const d = new Date("2026-12-23T06:30:00Z");
    expect(dayKey(d, "America/Los_Angeles")).toBe("2026-12-22");
    expect(dayKey(d, "Asia/Tokyo")).toBe("2026-12-23");
  });
});

describe("dayHeading", () => {
  it("Today, Yesterday, depois o dia da semana, no fuso do lifter (perto da meia-noite)", () => {
    // 23:30 em Los Angeles do dia 22 = 16:30 do dia 23 em Tóquio.
    const now = new Date("2026-12-23T07:30:00Z");
    expect(dayHeading("2026-12-22", now, "America/Los_Angeles")).toBe("Today");
    expect(dayHeading("2026-12-21", now, "America/Los_Angeles")).toBe("Yesterday");
    expect(dayHeading("2026-12-23", now, "Asia/Tokyo")).toBe("Today");
    expect(dayHeading("2026-12-22", now, "Asia/Tokyo")).toBe("Yesterday");
    expect(dayHeading("2026-12-17", now, "Asia/Tokyo")).toBe("Thu, Dec 17");
  });

  it("Yesterday atravessa a virada de mês e de ano", () => {
    expect(dayHeading("2026-12-31", new Date("2027-01-01T12:00:00Z"), "UTC")).toBe("Yesterday");
  });
});

describe("byDay", () => {
  const n = (id: string, day: string, kind: "entry" | "note", min: number) => ({ id, day, kind, createdAt: new Date(Date.UTC(2026, 11, 1, 0, min)) });

  it("dias do mais novo ao mais velho; treino primeiro, depois recados por hora", () => {
    const days = byDay([
      n("r1", "2026-12-23", "note", 1),
      n("r2", "2026-12-23", "note", 2),
      n("w2", "2026-12-23", "entry", 9),
      n("r3", "2026-12-23", "note", 3),
      n("w1", "2026-12-23", "entry", 8),
      n("old", "2026-12-20", "note", 0),
    ]);
    expect(days.map((d) => d.day)).toEqual(["2026-12-23", "2026-12-20"]);
    // QA 53: a day from before the cap with more than MAX_PER_DAY notes shows them all; none out of reach.
    expect(days[0].notes.map((x) => x.id)).toEqual(["w1", "w2", "r1", "r2", "r3"]);
    expect(days[0].notes.length).toBeGreaterThan(MAX_PER_DAY);
  });
});

describe("firstDays", () => {
  const w = (id: string, iso: string) => ({ id, startTime: new Date(iso) });
  const now = new Date("2026-12-23T20:00:00Z");

  it("hoje + os últimos 5 dias com treino; o treino mais novo de cada dia", () => {
    const plan = firstDays(
      [
        w("a", "2026-12-21T18:00:00Z"),
        w("b", "2026-12-21T09:00:00Z"),
        w("c", "2026-12-19T10:00:00Z"),
        w("d", "2026-12-17T18:00:00Z"),
        w("e", "2026-12-14T18:00:00Z"),
        w("f", "2026-12-12T09:00:00Z"),
        w("g", "2026-12-10T09:00:00Z"),
      ],
      now,
      "UTC",
    );
    expect(plan).toEqual([
      { day: "2026-12-23" },
      { day: "2026-12-21", workoutId: "a" },
      { day: "2026-12-19", workoutId: "c" },
      { day: "2026-12-17", workoutId: "d" },
      { day: "2026-12-14", workoutId: "e" },
      { day: "2026-12-12", workoutId: "f" },
    ]);
  });

  it("treinou hoje: hoje é sobre esse treino, e mais 5 dias antes", () => {
    const plan = firstDays([w("t", "2026-12-23T08:00:00Z"), w("y", "2026-12-22T08:00:00Z")], now, "UTC");
    expect(plan).toEqual([{ day: "2026-12-23", workoutId: "t" }, { day: "2026-12-22", workoutId: "y" }]);
  });

  it("sem treino: nada a escrever", () => {
    expect(firstDays([], now, "UTC")).toEqual([]);
  });
});

it("writingAbout: today, ou o dia da semana", () => {
  const now = new Date("2026-12-23T12:00:00Z");
  expect(writingAbout("2026-12-23", now, "UTC")).toBe("today");
  expect(writingAbout("2026-12-17", now, "UTC")).toBe("Thursday");
});
