import { randomBytes } from "node:crypto";
import { connection, NextResponse } from "next/server";
import { authorizeUrl } from "@/lib/hevy-oauth";
import { STATE_COOKIE } from "@/lib/session";

export async function GET() {
  await connection(); // o state é aleatório por request, nunca pré-renderizado
  const state = randomBytes(16).toString("base64url");
  const res = NextResponse.redirect(authorizeUrl(state));
  res.cookies.set(STATE_COOKIE, state, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax", // precisa voltar no redirect da Hevy para o callback
    maxAge: 600, // o code da Hevy expira em 10 min
    path: "/oauth",
  });
  return res;
}
