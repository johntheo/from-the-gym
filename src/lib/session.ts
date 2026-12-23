import { createHmac, timingSafeEqual } from "node:crypto";

export const SESSION_COOKIE = "ftg_session";
export const STATE_COOKIE = "ftg_oauth_state";

function hmac(value: string) {
  const secret = process.env.SESSION_SECRET;
  if (!secret) throw new Error("SESSION_SECRET vazio");
  return createHmac("sha256", secret).update(value).digest("base64url");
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
