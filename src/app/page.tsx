import { cookies } from "next/headers";
import Link from "next/link";
import { after } from "next/server";
import { Suspense } from "react";
import { CAST } from "@/cast/art";
import { getLifter, markSeen } from "@/lib/hevy-oauth";
import { syncLifter } from "@/lib/hevy-sync";
import { SESSION_COOKIE, verifySession } from "@/lib/session";
import { ensureLogbook, recados } from "@/logbook/logbook";
import { Logbook } from "./logbook-view";

const ERRORS: Record<string, string> = {
  denied: "You didn't connect Hevy. Nothing was saved.",
  state: "That sign-in link expired. Try connecting again.",
  hevy: "Hevy didn't let us in. Try connecting again.",
};

type Params = Promise<{ error?: string; erased?: string }>;

const nameOf = (id: string) => CAST.find((c) => c.id === id)?.name ?? id;

async function Connection({ searchParams }: { searchParams: Params }) {
  const lifterId = verifySession((await cookies()).get(SESSION_COOKIE)?.value);
  const lifter = lifterId ? await getLifter(lifterId) : null;
  const params = await searchParams;
  const error = ERRORS[params.error ?? ""];

  if (!lifter) {
    return (
      <>
        {error && <p role="alert">{error}</p>}
        <p>
          <a className="tape" href="/oauth/connect">Connect Hevy</a>
        </p>
        <p>
          Not ready? <Link href="/example">Read an example diary</Link>.
        </p>
      </>
    );
  }
  const sync = () => syncLifter(lifter.id).catch((err) => console.error("sync falhou", err));
  // Right after connecting the Logbook needs the history, so the first sync blocks (under Suspense);
  // after that only events are fetched, after responding.
  // shortcut: duas abas abertas ao mesmo tempo fazem o trabalho em dobro (idempotente); trocar por fila se pesar no rate limit.
  if (lifter.syncedAt) after(sync);
  else await sync();
  after(() => markSeen(lifter.id).catch((err) => console.error("markSeen falhou", err)));
  const [logbook, inbox] = await Promise.all([ensureLogbook(lifter.id), recados(lifter.id)]);

  return (
    <>
      {params.erased && <p role="status">Your data was erased. Hevy is still connected.</p>}
      <Logbook {...logbook} />
      {!logbook.workoutCount && (
        <p>
          Meanwhile, <Link href="/example">read an example diary</Link>.
        </p>
      )}

      <h2>Recados</h2>
      {inbox.length ? (
        <ul className="recados">
          {inbox.map((r) => (
            <li key={r.id}>
              {r.text} <span className="who">— {nameOf(r.character)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="empty">No recados yet. When your gym misses you, it&rsquo;ll leave one here.</p>
      )}

      <div className="account">
        <span>Connected as {lifter.username}.</span>
        <form action="/erase" method="post">
          <button type="submit">Erase my data</button>
        </form>
        <form action="/oauth/disconnect" method="post">
          <button type="submit">Disconnect &amp; delete everything</button>
        </form>
      </div>
    </>
  );
}

export default function Home({ searchParams }: { searchParams: Params }) {
  return (
    <main>
      <h1>From the Gym</h1>
      <p className="subtitle">Your gym keeps a diary about you.</p>
      <Suspense fallback={<p className="hand">Your gym is reading your logbook…</p>}>
        <Connection searchParams={searchParams} />
      </Suspense>
      <footer>
        {/* Text only, no Hevy logo (Developer Terms). Shown in the app, never on the cards. */}
        <span>Works with Hevy</span>
        <Link href="/privacy">Privacy</Link>
      </footer>
    </main>
  );
}
