import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import type { NextResponse } from "next/server";
import { env } from "./env";

export const SESSION_COOKIE = "ftg_session";
export const STATE_COOKIE = "ftg_oauth_state";
// Which account data a page was rendered from. A random id, no data, and readable by the page (not httpOnly): a page
// the client router kept from before a connect, erase or disconnect (in this tab or another) sees it changed.
export const VERSION_COOKIE = "ftg_v";

export function newVersion(res: NextResponse) {
  res.cookies.set(VERSION_COOKIE, randomUUID(), { secure: process.env.NODE_ENV === "production", sameSite: "lax", maxAge: 60 * 60 * 24 * 365, path: "/" });
}

function hmac(value: string) {
  return createHmac("sha256", env("SESSION_SECRET")).update(value).digest("base64url");
}

// Cookie de sessão: "<lifterId>.<hmac>". Sem tabela de sessões; disconnect apaga o lifter e o cookie perde o valor.
export function signSession(lifterId: string): string {
  return `${lifterId}.${hmac(lifterId)}`;
}

export function verifySession(cookie: string | undefined): string | null {
  if (!cookie) return null;
  const i = cookie.lastIndexOf(".");
  if (i < 1) return null;
  const id = cookie.slice(0, i);
  const sig = Buffer.from(cookie.slice(i + 1));
  const expected = Buffer.from(hmac(id));
  return sig.length === expected.length && timingSafeEqual(sig, expected) ? id : null;
}
