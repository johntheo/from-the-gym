import { cookies } from "next/headers";
import Link from "next/link";
import { after, connection } from "next/server";
import { Suspense } from "react";
import { getLifter, markSeen, TokenRejected } from "@/lib/hevy-oauth";
import { syncLifter } from "@/lib/hevy-sync";
import { daysLeft } from "@/lib/retention";
import { SESSION_COOKIE, verifySession } from "@/lib/session";
import { ensureLogbook, recados } from "@/logbook/logbook";
import { ConfirmDelete } from "./confirm-delete";
import { Erased } from "./erased";
import { ErrorNote, HevyAlert, LockerNote, Logbook, LooseNote, nameOf } from "./logbook-view";
import { RecadoButtons, StopTextsItem } from "./recado-buttons";

const ERRORS: Record<string, string> = {
  denied: "You didn't connect Hevy. Nothing was saved.",
  state: "That sign-in link expired. Try connecting again.",
  hevy: "Hevy didn't let us in. Try connecting again.",
};

type Params = Promise<{ error?: string; erased?: string }>;

const RECADOS_SHOWN = 5;
const TOKEN_WAIT_MS = 1_500;

type Recado = { id: string; character: string; text: string };
const recadoList = (rs: Recado[]) => (
  <ul className="recados">
    {rs.map((r) => (
      <li key={r.id}>
        <span className="text">{r.text}</span>
        <span className="who">{nameOf(r.character)}</span>
      </li>
    ))}
  </ul>
);

async function Connection({ searchParams }: { searchParams: Params }) {
  const lifterId = verifySession((await cookies()).get(SESSION_COOKIE)?.value);
  const lifter = lifterId ? await getLifter(lifterId) : null;
  const params = await searchParams;
  const error = ERRORS[params.error ?? ""];

  const connect = (
    <a className="tape" href="/oauth/connect">
      Connect Hevy
    </a>
  );
  if (!lifter) {
    return (
      <>
        {error ? (
          <ErrorNote id="oauth-error" title="NOT CONNECTED" text={error}>
            {connect}
          </ErrorNote>
        ) : (
          <p>{connect}</p>
        )}
        <p>
          Not ready? <Link href="/example">Read an example diary</Link>.
        </p>
      </>
    );
  }
  // Partial Prefetching also renders this for the session's App Shell, where the Hevy fetch gets aborted
  // (HANGING_PROMISE_REJECTION): wait for the real request so Hevy is called once per visit.
  await connection();
  const sync = () =>
    syncLifter(lifter.id).then(
      () => null,
      (err: unknown) => (console.error("sync falhou", err), err),
    );
  // Right after connecting the Logbook needs the history, so the first sync blocks (under Suspense);
  // after that only events are fetched, and we wait at most TOKEN_WAIT_MS: long enough for a refused token
  // to show the reconnect alert on this visit; a slow Hevy finishes after responding.
  // shortcut: duas abas abertas ao mesmo tempo fazem o trabalho em dobro (idempotente); trocar por fila se pesar no rate limit.
  let syncError: unknown = null;
  if (lifter.syncedAt) {
    const syncing = sync();
    after(() => syncing);
    const err = await Promise.race([syncing, new Promise<null>((r) => setTimeout(r, TOKEN_WAIT_MS, null))]);
    // Only a refused token is news here; any other failure keeps showing the cache, as before.
    if (err instanceof TokenRejected) syncError = err;
  } else {
    syncError = await sync();
    // A double tap on Try again runs two first syncs and one can fail; if the other one landed, there's no error.
    if (syncError && !(syncError instanceof TokenRejected) && (await getLifter(lifter.id))?.syncedAt) syncError = null;
  }
  const tokenFailed = !!lifter.tokenFailedAt || syncError instanceof TokenRejected;
  after(() => markSeen(lifter.id).catch((err) => console.error("markSeen falhou", err)));
  const [logbook, inbox] = await Promise.all([ensureLogbook(lifter.id), recados(lifter.id)]);

  return (
    <>
      {tokenFailed ? (
        <HevyAlert daysLeft={daysLeft(lifter.tokenFailedAt)} />
      ) : (
        syncError && (
          // Loading / again reruns the first sync (synced_at is still null). A plain <a>, not Link: a full reload,
          // so a double tap can't show the client router's stale answer (QA 28).
          <ErrorNote id="sync-error" title="HEVY DIDN'T ANSWER" text="I couldn't read your Hevy. Not you, them. Try again in a minute.">
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- a full reload on purpose (QA 28) */}
            <a className="tape" href="/">
              Try again
            </a>
          </ErrorNote>
        )
      )}
      {params.erased && (
        <Erased>
          <LooseNote
            role="forgotten"
            text={
              tokenFailed
                ? "Wiped clean. Reconnect Hevy and your next workout starts a new page."
                : "Wiped clean. Hevy is still connected, so your next workout starts a new page."
            }
          />
        </Erased>
      )}
      {/* Without the history, "0 workouts" would be a lie: the notes above say why. */}
      {(logbook.workoutCount > 0 || !(tokenFailed || syncError)) && <Logbook {...logbook} />}
      {!logbook.workoutCount && (
        <p>
          Meanwhile, <Link href="/example">read an example diary</Link>.
        </p>
      )}

      <h2 id="notes">Notes left for you</h2>
      {logbook.entries.length > 0 && <RecadoButtons />}
      {inbox.length ? (
        <>
          {recadoList(inbox.slice(0, RECADOS_SHOWN))}
          {inbox.length > RECADOS_SHOWN && (
            <details>
              <summary>Older notes ({inbox.length - RECADOS_SHOWN})</summary>
              {recadoList(inbox.slice(RECADOS_SHOWN))}
            </details>
          )}
        </>
      ) : (
        <p className="muted">No notes yet. When your gym misses you, it&rsquo;ll leave one here.</p>
      )}

      <h2>Your data</h2>
      <p className="account">
        {tokenFailed ? `Hevy stopped answering for ${lifter.username}.` : `Connected to Hevy as ${lifter.username}.`}
      </p>
      <ul className="data">
        <StopTextsItem />
        <li>
          <ConfirmDelete
            action="/erase"
            label="Erase my data"
            warning="This deletes your workouts and diary here. It can't be undone."
            confirm="Yes, erase my data"
          />
          <p className="muted">Deletes your workouts and diary here. Hevy stays connected; only new workouts come back.</p>
        </li>
        <li>
          <ConfirmDelete
            action="/oauth/disconnect"
            label="Disconnect & delete everything"
            warning="Deletes your workouts, diary pages and notes here, and disconnects Hevy. Your Hevy account isn't touched. This can't be undone."
            confirm="Yes, disconnect and delete"
          />
          <p className="muted">Deletes everything we keep and disconnects Hevy.</p>
        </li>
      </ul>
    </>
  );
}

export default function Home({ searchParams }: { searchParams: Params }) {
  return (
    <main>
      <h1>From the Gym</h1>
      <p className="subtitle">Your gym keeps a diary about you.</p>
      <Suspense
        fallback={
          <>
            <LockerNote role="noir" text="Your gym is reading your logbook. Every set. Every skipped Monday." />
            {/* Streaming swaps this fallback with a script: without JS it never goes, so the way in is here. */}
            <noscript>
              <p>Your logbook needs JavaScript to open.</p>
              <p>
                <a className="tape" href="/oauth/connect">
                  Connect Hevy
                </a>
              </p>
            </noscript>
          </>
        }
      >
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
