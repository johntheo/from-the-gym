import { type NextRequest, NextResponse } from "next/server";
import { trackServer } from "@/lib/analytics";
import { eraseLifterData } from "@/lib/hevy-sync";
import { newVersion, SESSION_COOKIE, verifySession } from "@/lib/session";

// Erase my data: apaga o cache e mantém a conexão (e a sessão). POST pelo mesmo motivo do disconnect.
export async function POST(request: NextRequest) {
  const lifterId = verifySession(request.cookies.get(SESSION_COOKIE)?.value);
  if (lifterId) {
    await eraseLifterData(lifterId);
    trackServer("erase_data", request);
  }
  const res = NextResponse.redirect(new URL("/?erased=1", request.url), 303);
  newVersion(res);
  return res;
}
