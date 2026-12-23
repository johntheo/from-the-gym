import { eq, like } from "drizzle-orm";
import { afterAll, describe, expect, it, vi } from "vitest";
import { castFacts } from "@/cast/casting";
import { db } from "@/db";
import { entries, lifters } from "@/db/schema";
import { exerciseName, extractFacts } from "@/facts/facts";
import { benchBro } from "@/facts/personas/bench-bro";
import { emptyAccount } from "@/facts/personas/empty-account";
import { januaryGhost } from "@/facts/personas/january-ghost";
import { newAccount } from "@/facts/personas/new-account";
import { checkText, clip, fallbackText, keyNumber, NOTE_MAX_CHARS, openRouterLlm, saveWritings, write, writeAll, type Llm } from "./writer";

const personas = { "Bench Bro": benchBro, "January Ghost": januaryGhost, "conta nova": newAccount, "conta vazia": emptyAccount };

/** LLM simulada: lê o número que o prompt exige e escreve uma entrada que o cita. */
const simulatedLlm: Llm = async ({ user }) => {
  const n = /must contain the number (\S+)/.exec(user)![1];
  return user.includes("kind: note") ? `${n}. I counted. You didn't.` : `I counted ${n}. You never asked me how I was doing. I'm fine. Really. I'll be here, waiting, like always.`;
};

describe("validação", () => {
  it("exige o número exato, sem pegar pedaço de outro número", () => {
    expect(checkText("You came 9 times.", "9", "entry")).toBeNull();
    expect(checkText("You came 19 times.", "9", "entry")).toMatch(/number/);
    expect(checkText("You came 9.5 times.", "9", "entry")).toMatch(/number/);
    expect(checkText("1,400 sets, and you still ignore me.", "1400", "entry")).toBeNull();
  });

  it("todo número do texto vem do fato", () => {
    const fact = { days: 192, from: "2026-06-01T07:00:00Z" };
    expect(checkText("June 1, 2026. You left me for 192 days.", "192", "entry", fact)).toBeNull();
    expect(checkText("Locker 41 here. You left me for 192 days.", "192", "entry", fact)).toMatch(/not in the fact \(41\)/);
  });

  it("não inventa dia, mês nem número por extenso que não estejam no fato", () => {
    const fact = { days: 192, from: "2026-06-01T07:00:00Z" };
    expect(checkText("Tuesday. You left me for 192 days.", "192", "entry", fact)).toMatch(/days or months.*Tuesday/);
    expect(checkText("192 days since March. You never called.", "192", "entry", fact)).toMatch(/March/);
    expect(checkText("Since June, 192 days. You may come back.", "192", "entry", fact)).toBeNull();
    expect(checkText("192 days. Three times you almost came back.", "192", "entry", fact)).toMatch(/spells out.*Three/);
    expect(checkText("192 days. No one asked you why.", "192", "entry", fact)).toBeNull();
    const weekdays = { top: { day: "Monday", count: 9 }, zero: ["Saturday"] };
    expect(checkText("9 Mondays. Saturday says hi to you.", "9", "entry", weekdays)).toBeNull();
    expect(checkText("9 Mondays and nine excuses from you.", "9", "entry", weekdays)).toBeNull();
    expect(checkText("9 Mondays. Friday misses you.", "9", "entry", weekdays)).toMatch(/Friday/);
    expect(checkText("192 days. You left in the rain.", "192", "entry", fact)).toMatch(/weather \(rain\)/);
    expect(checkText("9 Morning Pushes, all you.", "9", "entry", { title: "Morning Push", count: 9 })).toBeNull();
    expect(checkText("192 days. Tonight you came back.", "192", "entry", fact)).toMatch(/Tonight/);
    // Palavra inteira: "Chest Training" não libera "rain", "Knight Press" não libera "night".
    expect(checkText("9 times you trained in the rain.", "9", "entry", { title: "Chest Training", count: 9 })).toMatch(/rain/);
    expect(checkText("9 times you came at night.", "9", "entry", { title: "Knight Press", count: 9 })).toMatch(/night/);
  });

  it("gênero: não pega falso positivo nem palavra que vem do fato", () => {
    const fact = { title: "King Deadlift", count: 9 };
    expect(checkText("9 King Deadlifts, and you still came back.", "9", "entry", fact)).toBeNull();
    expect(checkText("9 Man Makers. You did every one.", "9", "entry", { exercise: "Man Maker", sessions: 9 })).toBeNull();
    expect(checkText("You rest 450 ms per set. 9 sets.", "9", "entry")).toBeNull();
    expect(checkText("A king-size 9 sets from you.", "9", "entry")).toBeNull();
    expect(checkText("9 sets. You train like it's Mr. Olympia.", "9", "entry")).toBeNull();
    // Fora do fato continua barrado.
    expect(checkText("9 sets. You train like a king.", "9", "entry", { count: 9 })).toMatch(/gendered/);
    expect(checkText("9 sets, man. You came back.", "9", "entry", { count: 9 })).toMatch(/gendered/);
    expect(checkText("9 sets. Ms. Locker misses you.", "9", "entry")).toMatch(/gendered/);
    expect(checkText("9 sets. He says you came back.", "9", "entry", fact)).toMatch(/gendered/);
    // The word is in an exercise name, but this "Man" isn't that name (QA): only the name itself passes.
    const manMaker = { exercise: "Man Maker", sessions: 9 };
    expect(checkText("Man, you did 9 Man Makers.", "9", "entry", manMaker)).toMatch(/gendered/);
    expect(checkText("9 sessions of Man Maker. Be a man, you said.", "9", "entry", manMaker)).toMatch(/gendered/);
    expect(checkText("9 sets. You train like a king.", "9", "entry", fact)).toMatch(/gendered/);
    expect(checkText("9 man makers. You did every one.", "9", "entry", manMaker)).toBeNull();
  });

  it("regenera quando a LLM inventa o dia ou o clima", async () => {
    const facts = extractFacts(benchBro);
    const c = castFacts(facts, benchBro.templates).find((x) => x.type === "crutch")!;
    const llm = vi.fn<Llm>().mockResolvedValueOnce(`Tuesday. ${keyNumber(c, facts)} times you came in from the rain.`).mockImplementation(simulatedLlm);
    expect(await write(c, facts, "entry", llm)).toMatchObject({ source: "llm" });
    expect(llm.mock.calls[1][0].user).toMatch(/rejected because it names days or months that are not in the fact \(Tuesday\)/);
    expect(llm.mock.calls[0][0].system).toMatch(/no day of the week.*weather.*place, other people/);
  });

  it("no máximo 45 palavras na entrada e ~110 caracteres no recado", () => {
    expect(checkText(`You did 9. ${"word ".repeat(43)}`, "9", "entry")).toMatch(/45/);
    expect(checkText(`You did 9. ${"x".repeat(NOTE_MAX_CHARS)}`, "9", "note")).toMatch(/characters/);
  });

  it("segunda pessoa e nunca fala de corpo", () => {
    expect(checkText("He came 9 times.", "9", "entry")).toMatch(/you/);
    expect(checkText("9 times you shut my door like a man with secrets.", "9", "entry")).toMatch(/gendered/);
    for (const w of ["Dames", "dames", "men", "Women", "guys", "girls", "ladies", "dudes", "bros", "sirs", "gentlemen", "boys", "himself",
      "gal", "gals", "king", "Kings", "queen", "queens", "fella", "fellas", "fellow", "lad", "lads", "lass", "lassie", "mister", "Mr", "Mrs", "Ms",
      "bruh", "bruv", "brah", "Doll", "dolls", "dollface", "bro", "broski", "brosef", "sis", "sisters", "brothers", "babe", "dad", "mom"])
      expect(checkText(`9 times you came. ${w} noticed.`, "9", "entry"), w).toMatch(/gendered/);
    expect(checkText("Doll, I never moved. You did, 9 times.", "9", "entry")).toMatch(/gendered/);
    expect(checkText("I miss you. 9 times, gone.", "9", "entry")).toBeNull();
    expect(checkText("You came 9 times and your belly noticed.", "9", "entry")).toMatch(/body/);
    expect(checkText("9 sessions. Your body deserves better.", "9", "entry")).toMatch(/body/);
  });
});

describe.each(Object.entries(personas))("%s", (_, persona) => {
  const facts = extractFacts(persona);
  const castings = castFacts(facts, persona.templates);

  it("cada entrada e cada recado citam o número certo", async () => {
    for (const kind of ["entry", "note"] as const) {
      const written = await writeAll(castings, facts, kind, simulatedLlm);
      expect(written).toHaveLength(castings.length);
      for (const w of written) {
        expect(w.source).toBe("llm");
        expect(checkText(w.text, keyNumber(w.casting, facts), kind, facts[w.casting.fact])).toBeNull();
      }
    }
  });

  it("o texto pronto de cada papel passa na validação", () => {
    for (const c of castings)
      for (const kind of ["entry", "note"] as const) expect(checkText(fallbackText(c, facts, kind), keyNumber(c, facts), kind, facts[c.fact])).toBeNull();
  });
});

describe("texto pronto com título longo (~100 caracteres)", () => {
  const long = "Push Pull Legs Upper Lower Chest Back Shoulders Arms Accessories Finisher Superset Circuit Program A";
  it.each([["Bench Bro", benchBro], ["January Ghost", januaryGhost]] as const)("%s: recado cabe e entrada passa", (_, persona) => {
    const facts = structuredClone(extractFacts(persona));
    if (facts.crutch) facts.crutch.title = long;
    if (facts.swapped) facts.swapped.to = long;
    if (facts.abandoned) facts.abandoned.title = long;
    if (facts.frozenLoad) facts.frozenLoad.title = long;
    if (facts.title) facts.title.mostCommon.title = long;
    const castings = castFacts(facts, persona.templates);
    expect(castings.some((c) => ["crutch", "swapped", "abandoned", "frozenLoad", "title"].includes(c.type))).toBe(true);
    for (const c of castings)
      for (const kind of ["entry", "note"] as const) {
        const text = fallbackText(c, facts, kind);
        expect(checkText(text, keyNumber(c, facts), kind, facts[c.fact]), `${c.type} ${kind}: ${text}`).toBeNull();
      }
  });
});

describe("clip", () => {
  it("não parte emoji ao meio", () => {
    const out = clip(`a${"💪".repeat(30)}`);
    expect(out).toBe(`a${"💪".repeat(19)}…`);
    expect(out).not.toMatch(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/);
  });
  it("não corta uma palavra a mais quando o corte cai num espaço", () => {
    const t = "Pull Legs Upper Lower Chest Back Day Arm Abs";
    expect([t.length, t[40]]).toEqual([44, " "]);
    expect(clip(t)).toBe("Pull Legs Upper Lower Chest Back Day Arm…");
    expect(clip("Pull Legs Upper Lower Chest Back Day Armsxyz")).toBe("Pull Legs Upper Lower Chest Back Day…");
  });
});

describe("escritor", () => {
  const facts = extractFacts(benchBro);
  const crutch = castFacts(facts, benchBro.templates).find((c) => c.type === "crutch")!;

  it("o número de cada tipo de fato", () => {
    const ghost = extractFacts(januaryGhost);
    const byType = Object.fromEntries(castFacts(ghost, januaryGhost.templates).map((c) => [c.type, keyNumber(c, ghost)]));
    expect(byType).toMatchObject({ abandoned: "335", longestGap: "192", crutch: "10", topMuscle: "30", swapped: "8" });
    expect(keyNumber(crutch, facts)).toBe("9");
  });

  it("a LLM recebe só o fato da entrada, nunca as notas ou o resto do histórico", async () => {
    const llm = vi.fn(simulatedLlm);
    await write(crutch, facts, "entry", llm);
    const { system, user } = llm.mock.calls[0][0];
    expect(user).toContain('"title":"Bench Press"');
    expect(user).toContain('"workouts":9');
    expect(user).not.toContain("muscles");
    expect(system).toMatch(/45 words/);
  });

  it("a LLM nunca recebe texto livre do lifter: títulos de treino e exercícios custom ficam de fora", async () => {
    const f = structuredClone(facts);
    f.title = { latest: "Leg day w/ Ana", mostCommon: { title: "Chest Day", count: 9 }, totalWorkouts: 9 };
    f.durationPerSet = { workoutId: "w1", title: "Chest Day", minutes: 75, sets: 10, secondsPerSet: 450 };
    f.crutch = { ...f.crutch!, title: "Ana's secret curl" };
    f.customExercises = ["Ana's secret curl"];
    for (const type of ["title", "durationPerSet", "crutch"] as const) {
      const c = { ...crutch, fact: type, type };
      const llm = vi.fn(simulatedLlm);
      await write(c, f, "entry", llm);
      const { user } = llm.mock.calls[0][0];
      expect(user, type).not.toMatch(/Chest Day|Ana|w1/);
    }
  });

  it("nome do exercício sem o equipamento entre parênteses, no prompt e no texto pronto", async () => {
    expect(exerciseName("Bench Press (Barbell)")).toBe("Bench Press");
    expect(exerciseName("Squat")).toBe("Squat");
    expect(exerciseName("(Barbell)")).toBe("(Barbell)");
    expect(exerciseName("Squat (Smith Machine). 5 sets (100 kg each), 3 (three!) drop sets")).toBe("Squat. 5 sets (100 kg each), 3 (three!) drop sets");
    const llm = vi.fn(simulatedLlm);
    await write(crutch, facts, "entry", llm);
    expect(llm.mock.calls[0][0].user).not.toContain("(Barbell)");
    expect(fallbackText(crutch, facts, "entry")).toContain("Bench Press.");
    expect(fallbackText(crutch, facts, "entry")).not.toContain("(Barbell)");
  });

  it("regenera quando falta o número e usa o texto pronto se a LLM não acertar", async () => {
    const llm = vi.fn<Llm>().mockResolvedValueOnce("You and me, forever.").mockImplementation(simulatedLlm);
    expect(await write(crutch, facts, "entry", llm)).toMatchObject({ source: "llm" });
    expect(llm).toHaveBeenCalledTimes(2);
    expect(llm.mock.calls[1][0].user).toMatch(/previous attempt was rejected/);

    const bad = vi.fn<Llm>().mockResolvedValue("Your body, my bench.");
    const w = await write(crutch, facts, "entry", bad);
    expect(bad).toHaveBeenCalledTimes(3);
    expect(w).toMatchObject({ source: "fallback", text: fallbackText(crutch, facts, "entry") });
  });

  it("usa o texto pronto se a LLM der erro ou não houver chave", async () => {
    const failing = vi.fn<Llm>().mockRejectedValue(new Error("boom"));
    expect(await write(crutch, facts, "entry", failing)).toMatchObject({ source: "fallback" });
    expect(await write(crutch, facts, "entry", null)).toMatchObject({ source: "fallback" });
  });

  it("OpenRouter: modelo do env, sem guardar dados, só o texto de volta", async () => {
    const fetchMock = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(async () => Response.json({ choices: [{ message: { content: " hi 9 " } }] }));
    vi.stubGlobal("fetch", fetchMock);
    try {
      expect(openRouterLlm("")).toBeNull();
      expect(await openRouterLlm("k", "")!({ system: "s", user: "u" })).toBe("hi 9");
      const [url, init] = fetchMock.mock.calls[0];
      expect(url).toBe("https://openrouter.ai/api/v1/chat/completions");
      expect(new Headers(init.headers).get("authorization")).toBe("Bearer k");
      const body = JSON.parse(init.body as string);
      expect(body.model).toBe("anthropic/claude-sonnet-5.5");
      expect(body.provider).toMatchObject({ data_collection: "deny" });
      expect(body.reasoning).toEqual({ effort: "low" });
      await openRouterLlm("k", "x/y")!({ system: "s", user: "u" });
      expect(JSON.parse(fetchMock.mock.calls[1][1].body as string).model).toBe("x/y");

      fetchMock.mockResolvedValueOnce(new Response("{}", { status: 500 }));
      await expect(openRouterLlm("k")!({ system: "s", user: "u" })).rejects.toThrow(/500/);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("banco", () => {
  afterAll(async () => {
    await db.delete(lifters).where(like(lifters.hevyUserId, "writertest-%"));
  });

  it("guarda entradas e recados do lifter e apaga junto com ele", async () => {
    const [{ id }] = await db
      .insert(lifters)
      .values({ hevyUserId: `writertest-${Date.now()}`, username: "w", accessToken: "x", refreshToken: "x", accessTokenExpiresAt: new Date() })
      .returning({ id: lifters.id });
    const facts = extractFacts(januaryGhost);
    const castings = castFacts(facts, januaryGhost.templates);
    await saveWritings(id, [...(await writeAll(castings, facts, "entry", null)), ...(await writeAll(castings.slice(0, 1), facts, "note", null))], { day: "2026-12-23", max: 99 });

    const rows = await db.select().from(entries).where(eq(entries.lifterId, id));
    expect(rows).toHaveLength(castings.length + 1);
    expect(rows.filter((r) => r.kind === "note")).toHaveLength(1);
    // Same created_at for all: find the row instead of trusting the order (QA 49).
    expect(rows.find((r) => r.kind === "entry" && r.fact === castings[0].fact)).toMatchObject({ fact: castings[0].fact, type: castings[0].type, character: castings[0].character, role: castings[0].role, source: "fallback" });

    await db.delete(lifters).where(eq(lifters.id, id));
    expect(await db.select().from(entries).where(eq(entries.lifterId, id))).toHaveLength(0);
  });
});
