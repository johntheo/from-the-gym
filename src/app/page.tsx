import { cookies } from "next/headers";
import Link from "next/link";
import { after } from "next/server";
import { Suspense } from "react";
import { getLifter, markSeen } from "@/lib/hevy-oauth";
import { syncLifter } from "@/lib/hevy-sync";
import { SESSION_COOKIE, verifySession } from "@/lib/session";

const ERRORS: Record<string, string> = {
  denied: "You didn't connect Hevy. Nothing was saved.",
  state: "That sign-in link expired. Try connecting again.",
  hevy: "Hevy didn't let us in. Try connecting again.",
};

type Params = Promise<{ error?: string; erased?: string }>;

async function Connection({ searchParams }: { searchParams: Params }) {
  const lifterId = verifySession((await cookies()).get(SESSION_COOKIE)?.value);
  const lifter = lifterId ? await getLifter(lifterId) : null;
  const params = await searchParams;
  const error = ERRORS[params.error ?? ""];

  if (!lifter) {
    return (
      <>
        {error && <p role="alert">{error}</p>}
        <a href="/oauth/connect">Connect Hevy</a>
      </>
    );
  }
  // Sincroniza depois de responder: logo após conectar baixa o histórico; nas visitas seguintes, só os eventos.
  // shortcut: duas abas abertas ao mesmo tempo fazem o trabalho em dobro (idempotente); trocar por fila se pesar no rate limit.
  after(() => syncLifter(lifter.id).catch((err) => console.error("sync falhou", err)));
  after(() => markSeen(lifter.id).catch((err) => console.error("markSeen falhou", err)));
  return (
    <>
      <p>Connected as {lifter.username}.</p>
      {params.erased && <p role="status">Your data was erased. Hevy is still connected.</p>}
      <form action="/erase" method="post">
        <button type="submit">Erase my data</button>
      </form>
      <form action="/oauth/disconnect" method="post">
        <button type="submit">Disconnect &amp; delete everything</button>
      </form>
    </>
  );
}

export default function Home({ searchParams }: { searchParams: Params }) {
  return (
    <main>
      <h1>From the Gym</h1>
      <p>Your gym keeps a diary about you.</p>
      <Suspense>
        <Connection searchParams={searchParams} />
      </Suspense>
      <footer>
        <Link href="/privacy">Privacy</Link>
      </footer>
    </main>
  );
}
