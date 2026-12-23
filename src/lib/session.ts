import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import type { NextResponse } from "next/server";
import { env } from "./env";

export const SESSION_COOKIE = "ftg_session";
export const STATE_COOKIE = "ftg_oauth_state";
// Which account data a page was rendered from. A random id, no data, and readable by the page (not httpOnly): a page
// the client router kept from before a connect, erase or disconnect (in this tab or another) sees it changed.
export const VERSION_COOKIE = "ftg_v";

/**
 * Inlined in layout.tsx, before hydration (QA 50). Back to the home after a connect, erase or disconnect in another tab:
 * on popstate, before the client router paints its cached home, hide the page if the cookie changed since the last home
 * rendered here (<Revalidate> writes that version on <html data-v>). <Revalidate> on the home shows it again once the
 * fresh render is in. A useLayoutEffect alone still let WebKit paint 1 to 3 frames of the old notes.
 */
export const STALE_SCRIPT = `try{addEventListener("popstate",function(){var h=document.documentElement,m=document.cookie.match(/(?:^|; )${VERSION_COOKIE}=([^;]*)/);if(location.pathname==="/"&&h.dataset.v!==undefined&&h.dataset.v!==(m?m[1]:""))h.classList.add("stale")},true)}catch(e){}`;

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
