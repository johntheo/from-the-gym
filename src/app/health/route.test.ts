import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/server", () => ({ connection: async () => {} }));

describe("GET /health", () => {
  afterEach(() => {
    vi.doUnmock("@/db");
    vi.resetModules();
  });

  it("responde ok quando o banco responde", async () => {
    const { GET } = await import("./route");
    const res = await GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, db: "ok" });
  });

  it("responde 503 sem vazar o erro quando o banco falha", async () => {
    vi.doMock("@/db", () => ({
      db: { execute: async () => { throw new Error("password authentication failed for user x"); } },
    }));
    const { GET } = await import("./route");
    const res = await GET();
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ ok: false, db: "down" });
  });
});
