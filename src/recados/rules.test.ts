import { describe, expect, it } from "vitest";
import { canSend, habitualDay, trigger, vanished } from "./rules";

const SP = "America/Sao_Paulo"; // UTC-3, sem horário de verão
const d = (iso: string) => new Date(iso);
const daysBefore = (now: Date, ...days: number[]) => days.map((n) => new Date(now.getTime() - n * 86_400_000));

describe("sumiço: 2× o intervalo mediano, mínimo 4 dias", () => {
  const now = d("2026-12-23T18:00:00Z");

  it("sem treino não há de onde sumir", () => {
    expect(vanished([], now)).toBe(false);
  });

  it("treino a cada 2 dias: mediana 2, vale o mínimo de 4", () => {
    expect(vanished(daysBefore(now, 3, 5, 7, 9), now)).toBe(false);
    expect(vanished(daysBefore(now, 4, 6, 8, 10), now)).toBe(true);
  });

  it("treino semanal: mediana 7, só depois de 14 dias", () => {
    expect(vanished(daysBefore(now, 13, 20, 27, 34), now)).toBe(false);
    expect(vanished(daysBefore(now, 14, 21, 28, 35), now)).toBe(true);
  });

  it("usa a mediana, não a média: um sumiço antigo não estica o prazo", () => {
    // intervalos 2, 2, 100 → mediana 2 (média seria 34)
    expect(vanished(daysBefore(now, 5, 7, 9, 109), now)).toBe(true);
  });

  it("um treino só: vale o mínimo", () => {
    expect(vanished(daysBefore(now, 3), now)).toBe(false);
    expect(vanished(daysBefore(now, 4), now)).toBe(true);
  });
});

describe("dia habitual sem treino", () => {
  // Quarta, 23/12/2026, 15h em São Paulo.
  const now = d("2026-12-23T18:00:00Z");
  const wednesdays = (...weeksAgo: number[]) => weeksAgo.map((w) => new Date(d("2026-12-23T22:00:00Z").getTime() - w * 7 * 86_400_000));

  it("treinou em 3 das últimas 4 quartas e ainda não hoje", () => {
    expect(habitualDay(wednesdays(1, 2, 4), now, SP)).toBe(true);
  });

  it("2 de 4 não é hábito", () => {
    expect(habitualDay(wednesdays(1, 3), now, SP)).toBe(false);
  });

  it("já treinou hoje", () => {
    expect(habitualDay([...wednesdays(1, 2, 3), d("2026-12-23T11:00:00Z")], now, SP)).toBe(false);
  });

  it("o dia é o do fuso do navegador: 22h de quarta em SP é quinta em UTC", () => {
    // Treinos às 22h de quarta em SP (01h de quinta UTC).
    const late = [1, 2, 3].map((w) => new Date(d("2026-12-24T01:00:00Z").getTime() - w * 7 * 86_400_000));
    expect(habitualDay(late, now, SP)).toBe(true);
    expect(habitualDay(late, now, "UTC")).toBe(false);
  });
});

describe("gatilho", () => {
  const now = d("2026-12-23T18:00:00Z");
  it("sumiço vem antes do dia habitual (os dois valem no 1º caso); nenhum dos dois, nada", () => {
    expect(trigger(daysBefore(now, 14, 21, 28), now, SP)).toBe("vanished");
    expect(trigger(daysBefore(now, 1, 7, 14, 21), now, SP)).toBe("habitual");
    expect(trigger(daysBefore(now, 1, 2, 3), now, SP)).toBeNull();
  });
});

describe("limites: 1 por dia, 3 por semana, nunca das 22h às 8h", () => {
  const afternoon = d("2026-12-23T18:00:00Z"); // 15h em SP

  it("livre quando nunca mandou nada", () => {
    expect(canSend([], afternoon, SP)).toBe(true);
  });

  it("silêncio das 22h às 8h no fuso do navegador", () => {
    expect(canSend([], d("2026-12-24T00:59:00Z"), SP)).toBe(true); // 21h59
    expect(canSend([], d("2026-12-24T01:00:00Z"), SP)).toBe(false); // 22h
    expect(canSend([], d("2026-12-23T10:59:00Z"), SP)).toBe(false); // 7h59
    expect(canSend([], d("2026-12-23T11:00:00Z"), SP)).toBe(true); // 8h
    expect(canSend([], d("2026-12-23T22:00:00Z"), "Asia/Tokyo")).toBe(false); // 7h em Tóquio
    expect(canSend([], d("2026-12-23T23:00:00Z"), "Asia/Tokyo")).toBe(true); // 8h em Tóquio
  });

  it("1 por dia no calendário local", () => {
    expect(canSend([d("2026-12-23T11:30:00Z")], afternoon, SP)).toBe(false); // hoje às 8h30
    expect(canSend([d("2026-12-23T02:00:00Z")], afternoon, SP)).toBe(true); // ontem às 23h em SP
  });

  it("3 por semana (7 dias corridos)", () => {
    const three = daysBefore(afternoon, 1, 2, 3);
    expect(canSend(three, afternoon, SP)).toBe(false);
    expect(canSend(daysBefore(afternoon, 1, 2, 7), afternoon, SP)).toBe(true);
  });
});

describe("crons do vercel.json: todo fuso cai em horário permitido", async () => {
  const { crons } = (await import("../../vercel.json")).default;
  const hours = crons.filter((c) => c.path === "/cron/recados").map((c) => Number(c.schedule.split(" ")[1]));
  const zones = ["Asia/Kolkata", "Asia/Tokyo", "Australia/Sydney", "Pacific/Auckland", "Pacific/Honolulu", SP, "Europe/London", "America/Los_Angeles"];

  // Todo dia de 2027 (pega os dois lados do horário de verão): ao menos um cron fora do silêncio.
  it.each(zones)("%s", (zone) => {
    for (let day = 0; day < 365; day++) {
      const ok = hours.some((h) => canSend([], new Date(Date.UTC(2027, 0, 1 + day, h)), zone));
      expect(ok, `${zone} dia ${day}`).toBe(true);
    }
  });
});
