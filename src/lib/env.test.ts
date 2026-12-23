import { afterEach, expect, it, vi } from "vitest";
import { register } from "@/instrumentation";
import { databaseUrl, migrationUrl } from "./env";
import { authorizeUrl } from "./hevy-oauth";
import { signSession } from "./session";

afterEach(() => vi.unstubAllEnvs());

it("boot recusa subir sem as variáveis obrigatórias e diz quais faltam", () => {
  vi.stubEnv("HEVY_CLIENT_ID", "");
  vi.stubEnv("SESSION_SECRET", "");
  expect(() => register()).toThrow(/HEVY_CLIENT_ID.*SESSION_SECRET|SESSION_SECRET.*HEVY_CLIENT_ID/);
});

it("connect sem HEVY_CLIENT_ID dá erro claro em vez de mandar client_id vazio para a Hevy", () => {
  vi.stubEnv("HEVY_CLIENT_ID", "");
  vi.stubEnv("HEVY_REDIRECT_URI", "http://localhost/oauth/callback");
  expect(() => authorizeUrl("s")).toThrow("HEVY_CLIENT_ID");
});

it("sessão sem SESSION_SECRET dá erro claro", () => {
  vi.stubEnv("SESSION_SECRET", "");
  expect(() => signSession("x")).toThrow("SESSION_SECRET");
});

it("URL do banco: DATABASE_URL ganha de FTG_DATABASE_URL, e vazio conta como ausente", () => {
  expect(databaseUrl({ DATABASE_URL: "a", FTG_DATABASE_URL: "b" })).toBe("a");
  expect(databaseUrl({ DATABASE_URL: "", FTG_DATABASE_URL: "b" })).toBe("b");
  expect(databaseUrl({ DATABASE_URL: "", FTG_DATABASE_URL: "" })).toBeUndefined();
});

it("URL de migração prefere a sem pooler e cai na do app", () => {
  expect(migrationUrl({ DATABASE_URL_UNPOOLED: "u", FTG_DATABASE_URL_UNPOOLED: "fu", DATABASE_URL: "a" })).toBe("u");
  expect(migrationUrl({ DATABASE_URL_UNPOOLED: "", FTG_DATABASE_URL_UNPOOLED: "fu", DATABASE_URL: "a" })).toBe("fu");
  expect(migrationUrl({ FTG_DATABASE_URL: "b" })).toBe("b");
});

it("boot aceita só FTG_DATABASE_URL (integração Neon) e reclama quando nenhuma existe", () => {
  vi.stubEnv("DATABASE_URL", "");
  vi.stubEnv("FTG_DATABASE_URL", "");
  expect(() => register()).toThrow("DATABASE_URL");
  vi.stubEnv("FTG_DATABASE_URL", "postgres://neon");
  expect(() => register()).not.toThrow(/DATABASE_URL/);
});
