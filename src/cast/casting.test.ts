import { describe, expect, it } from "vitest";
import { CAST } from "./art";
import { castFacts, equipmentCharacter, logbook } from "./casting";
import { extractFacts, type Facts } from "@/facts/facts";
import { templates } from "@/facts/personas/build";
import { benchBro } from "@/facts/personas/bench-bro";
import { emptyAccount } from "@/facts/personas/empty-account";
import { januaryGhost } from "@/facts/personas/january-ghost";
import { newAccount } from "@/facts/personas/new-account";

const personas = { "Bench Bro": benchBro, "January Ghost": januaryGhost, "conta nova": newAccount, "conta vazia": emptyAccount };

describe("busca do personagem", () => {
  it("acha o personagem pela palavra-chave, depois pelo equipamento, depois o genérico", () => {
    expect(equipmentCharacter("Pull Up", templates)).toBe("the-pull-up-bar");
    expect(equipmentCharacter("Squat (Barbell)", templates)).toBe("the-squat-rack");
    expect(equipmentCharacter("Lat Pulldown (Cable)", templates)).toBe("the-lat-pulldown");
    expect(equipmentCharacter("Cable Fly Crossovers", templates)).toBe("the-cable-machine");
    expect(equipmentCharacter("Bicep Curl (Dumbbell)", templates)).toBe("the-dumbbell-rack");
    expect(equipmentCharacter("Triceps Pushdown", templates)).toBe("the-machine-in-the-corner");
    expect(equipmentCharacter("Exercício custom que não existe", templates)).toBe("the-machine-in-the-corner");
  });
});

describe.each(Object.entries(personas))("%s", (_, persona) => {
  const facts = extractFacts(persona);
  const castings = castFacts(facts, persona.templates);

  it("nenhum fato fica sem personagem", () => {
    const present = (Object.keys(facts) as (keyof Facts)[]).filter((k) => k !== "customExercises" && facts[k] !== null);
    expect(new Set(castings.map((c) => c.fact))).toEqual(new Set(present));
    for (const c of castings) expect(CAST.map((x) => x.id)).toContain(c.character);
  });

  it("Logbook: até 3 fatos de 3 personagens, sem repetir o tipo", () => {
    const book = logbook(castings);
    expect(book.length).toBe(Math.min(3, castings.length));
    expect(new Set(book.map((c) => c.character)).size).toBe(book.length);
    expect(new Set(book.map((c) => c.type)).size).toBe(book.length);
  });
});

describe("papéis", () => {
  it("January Ghost: o agachamento é o ex magoado e o esquecido; o armário é noir", () => {
    const castings = castFacts(extractFacts(januaryGhost), templates);
    expect(castings).toContainEqual({ fact: "swapped", type: "swapped", character: "the-squat-rack", role: "ex" });
    expect(castings).toContainEqual({ fact: "abandoned", type: "abandoned", character: "the-squat-rack", role: "forgotten" });
    expect(castings).toContainEqual({ fact: "longestGap", type: "longestGap", character: "the-locker", role: "noir" });
    expect(castings).toContainEqual({ fact: "crutch", type: "crutch", character: "the-lat-pulldown", role: "clingy" });
  });

  it("Bench Bro: supino grudento, peito exausto, abdômen carente, domingo passivo-agressivo", () => {
    const castings = castFacts(extractFacts(benchBro), templates);
    expect(castings).toContainEqual({ fact: "crutch", type: "crutch", character: "the-flat-bench", role: "clingy" });
    expect(castings).toContainEqual({ fact: "muscles", type: "topMuscle", character: "chest", role: "exhausted" });
    expect(castings).toContainEqual({ fact: "muscles", type: "bottomMuscle", character: "abdominals", role: "needy" });
    expect(castings).toContainEqual({ fact: "weekdays", type: "weekdays", character: "tuesday", role: "passive-aggressive" });
  });

  it("Logbook do January Ghost começa pelas histórias de abandono", () => {
    expect(logbook(castFacts(extractFacts(januaryGhost), templates)).map((c) => c.type)).toEqual(["swapped", "crutch", "longestGap"]);
  });
});
