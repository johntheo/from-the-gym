import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { lifters } from "@/db/schema";
import { decrypt, encrypt } from "./crypto";
import { env } from "./env";

// Endpoints do guia OAuth em developers.hevy.com/docs (a Hevy não tem endpoint de revogação).
export const HEVY_AUTHORIZE_URL = "https://hevy.com/oauth/authorize";
export const HEVY_TOKEN_URL = "https://hevy.com/api/token";
const EXPIRY_MARGIN_MS = 60_000;
// Every Hevy call gives up after this: a Hevy that never answers is a failed sync, not a page stuck loading.
export const HEVY_TIMEOUT_MS = 8_000;

type TokenResponse = {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  user_id: string; // só na troca do code; o refresh não devolve
  username: string;
};

export function authorizeUrl(state: string): string {
  const url = new URL(HEVY_AUTHORIZE_URL);
  url.searchParams.set("client_id", env("HEVY_CLIENT_ID"));
  url.searchParams.set("redirect_uri", env("HEVY_REDIRECT_URI"));
  url.searchParams.set("state", state);
  return url.toString();
}

/** A Hevy recusou o token (4xx, menos 429): não adianta tentar de novo; o lifter precisa reconectar. */
export class TokenRejected extends Error {}

async function postToken(params: Record<string, string>): Promise<TokenResponse> {
  const res = await fetch(HEVY_TOKEN_URL, {
    method: "POST",
    signal: AbortSignal.timeout(HEVY_TIMEOUT_MS),
    body: new URLSearchParams({
      ...params,
      client_id: env("HEVY_CLIENT_ID"),
      client_secret: env("HEVY_CLIENT_SECRET"),
    }),
  });
  // Não inclui o corpo da resposta no erro: pode ecoar tokens ou o secret em logs.
  if (!res.ok) {
    const Err = res.status >= 400 && res.status < 500 && res.status !== 429 ? TokenRejected : Error;
    throw new Err(`Hevy token endpoint: HTTP ${res.status}`);
  }
  return res.json();
}

function tokenColumns(t: TokenResponse) {
  return {
    accessToken: encrypt(t.access_token),
    refreshToken: encrypt(t.refresh_token),
    accessTokenExpiresAt: new Date(Date.now() + t.expires_in * 1000),
    tokenFailedAt: null,
  };
}

/** Troca o code do callback por tokens e cria (ou reconecta) o lifter. Devolve o id do lifter. */
export async function connectLifter(code: string): Promise<string> {
  const t = await postToken({ grant_type: "authorization_code", code });
  const values = { hevyUserId: t.user_id, username: t.username, lastSeenAt: new Date(), ...tokenColumns(t) };
  const [row] = await db
    .insert(lifters)
    .values(values)
    .onConflictDoUpdate({ target: lifters.hevyUserId, set: values })
    .returning({ id: lifters.id });
  return row.id;
}

/**
 * Access token válido do lifter. Se expirou, faz refresh numa transação com a linha travada
 * (o refresh token é de uso único: dois refreshes simultâneos derrubariam a conexão) e grava o
 * token novo antes de devolver o access token.
 */
export async function getAccessToken(lifterId: string): Promise<string> {
  try {
    return await refreshIfNeeded(lifterId);
  } catch (err) {
    // Fora da transação (que já fez rollback).
    if (err instanceof TokenRejected) await markTokenFailed(lifterId);
    throw err;
  }
}

/** A Hevy recusou o token do lifter. Guarda só a primeira falha: a retenção apaga 7 dias depois dela. */
export async function markTokenFailed(lifterId: string): Promise<void> {
  await db
    .update(lifters)
    .set({ tokenFailedAt: new Date() })
    .where(and(eq(lifters.id, lifterId), isNull(lifters.tokenFailedAt)));
}

async function refreshIfNeeded(lifterId: string): Promise<string> {
  return db.transaction(async (tx) => {
    const [l] = await tx.select().from(lifters).where(eq(lifters.id, lifterId)).for("update");
    if (!l) throw new Error("lifter não encontrado");
    if (l.accessTokenExpiresAt.getTime() - EXPIRY_MARGIN_MS > Date.now()) return decrypt(l.accessToken);

    const t = await postToken({ grant_type: "refresh_token", refresh_token: decrypt(l.refreshToken) });
    await tx.update(lifters).set(tokenColumns(t)).where(eq(lifters.id, lifterId));
    return t.access_token;
  });
}

/** Disconnect & delete everything: apaga o lifter (e, por cascade, tudo dele). */
export async function deleteLifter(lifterId: string): Promise<void> {
  await db.delete(lifters).where(eq(lifters.id, lifterId));
}

/** A home visit: for retention, and the browser's zone (tz cookie) for pages written without a request. */
export async function markSeen(lifterId: string, timeZone?: string): Promise<void> {
  await db.update(lifters).set({ lastSeenAt: new Date(), ...(timeZone && { timeZone }) }).where(eq(lifters.id, lifterId));
}

export async function getLifter(lifterId: string) {
  const [l] = await db
    .select({ id: lifters.id, username: lifters.username, syncedAt: lifters.syncedAt, tokenFailedAt: lifters.tokenFailedAt, lastSeenAt: lifters.lastSeenAt, diaryReadyAt: lifters.diaryReadyAt, diaryStartedAt: lifters.diaryStartedAt })
    .from(lifters)
    .where(eq(lifters.id, lifterId));
  return l ?? null;
}
