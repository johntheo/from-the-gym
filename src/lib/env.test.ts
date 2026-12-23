import { afterEach, expect, it, vi } from "vitest";
import { register } from "@/instrumentation";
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
