import { cookies } from "next/headers";
import Link from "next/link";
import { after, connection } from "next/server";
import { Suspense } from "react";
import { getLifter, markSeen, TokenRejected } from "@/lib/hevy-oauth";
import { syncLifter } from "@/lib/hevy-sync";
import { daysLeft } from "@/lib/retention";
import { NOTES_READ_COOKIE, notesReadAt } from "@/lib/notes-read";
import { SESSION_COOKIE, verifySession } from "@/lib/session";
import { lifterZone } from "@/lib/entry";
import { TZ_COOKIE } from "@/lib/zone";
import { diaryPages, ensureLogbook, exampleLogbook, recados } from "@/logbook/logbook";
import { AppBar, MenuLink, OutMenu } from "./app-bar";
import { ConnectHevy } from "./connect-hevy";
import { ZoneCheck } from "./zone-check";
import { ConfirmDelete } from "./confirm-delete";
import { Erased } from "./erased";
import { ErrorNote, ExampleStack, HevyAlert, LoadingStack, Logbook, LooseNote } from "./logbook-view";
import { TextsSwitch } from "./recado-buttons";
import { Revalidate } from "./revalidate";

const ERRORS: Record<string, string> = {
  denied: "You didn't connect Hevy. Nothing was saved.",
  state: "That sign-in link expired. Try connecting again.",
  hevy: "Hevy didn't let us in. Try connecting again.",
};

type Params = Promise<{ error?: string; erased?: string }>;

const TOKEN_WAIT_MS = 1_500;

async function Connection({ searchParams }: { searchParams: Params }) {
  const jar = await cookies();
  const lifterId = verifySession(jar.get(SESSION_COOKIE)?.value);
  const lifter = lifterId ? await getLifter(lifterId) : null;
  const params = await searchParams;
  const error = ERRORS[params.error ?? ""];

  const connect = <ConnectHevy source="home" />;
  if (!lifter) {
    return (
      <>
        <AppBar menu={<OutMenu />} menuTitle="From the Gym" />
        <main className="stack">
          <h1 className="sr-only">From the Gym</h1>
          {error && (
            <ErrorNote id="oauth-error" title="NOT CONNECTED" text={error}>
              {connect}
            </ErrorNote>
          )}
          <ExampleStack
            entries={exampleLogbook()}
            after={
              <div className="lede">
                <p>Your gym equipment reads your Hevy workouts and writes you notes like this one.</p>
                {!error && <p>{connect}</p>}
                <p>
                  <Link href="/example">Read a whole example diary</Link>
                </p>
              </div>
            }
          />
        </main>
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
  // Read before markSeen moves lastSeenAt: notes left since the last visit are new.
  after(() => markSeen(lifter.id).catch((err) => console.error("markSeen falhou", err)));
  const [logbook, diary, inbox, timeZone] = await Promise.all([
    ensureLogbook(lifter.id), diaryPages(lifter.id), recados(lifter.id), lifterZone(lifter.id, jar.get(TZ_COOKIE)?.value),
  ]);

  // New = after the last home visit (before markSeen) and after the last read on /notes (cookie, QA 41).
  const readAt = notesReadAt(lifter.lastSeenAt, jar.get(NOTES_READ_COOKIE)?.value);
  const newNotes = inbox.filter((r) => r.createdAt > readAt).length;

  const menu = (
    <>
      <MenuLink href={`/notes?since=${readAt.getTime()}`} title="Notes left for you" sub={inbox.length ? "What your gym said while you were away." : "None yet. When your gym misses you, it'll leave one."} badge={newNotes ? `${newNotes} new` : inbox.length ? String(inbox.length) : undefined} />
      <TextsSwitch />
      <h3 className="menu-label">Your data</h3>
      <p className="row account">
        <span className="row-text">
          <span className="row-title">{tokenFailed ? `Hevy stopped answering for ${lifter.username}.` : `Connected to Hevy as ${lifter.username}.`}</span>
          <span className="row-sub">We read your workouts. We never change them unless you tap &ldquo;Add to Hevy&rdquo;.</span>
        </span>
      </p>
      <MenuLink href="/privacy" title="Privacy" />
      <ul className="data">
        <li>
          <ConfirmDelete
            action="/erase"
            label="Erase my data"
            warning="This deletes your workouts, diary and notes here, and your gym stops texting you. It can't be undone."
            confirm="Yes, erase my data"
          />
          <p className="muted">Deletes your workouts, diary and notes here, and stops the texts. Hevy stays connected; only new workouts come back.</p>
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
      {/* Text only, no Hevy logo (Developer Terms). Shown in the app, never on the cards. */}
      <p className="muted fine">Works with Hevy. Both red buttons ask once more before deleting anything.</p>
    </>
  );

  return (
    <>
      <ZoneCheck zone={timeZone} cookie={jar.get(TZ_COOKIE)?.value} />
      <AppBar menu={menu} newNotes={newNotes} />
      <Revalidate stamp={crypto.randomUUID()} />
      <main className="stack">
        <h1 className="sr-only">From the Gym</h1>
        {tokenFailed ? (
          <HevyAlert daysLeft={daysLeft(lifter.tokenFailedAt)} />
        ) : (
          !!syncError && (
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
        {(logbook.workoutCount > 0 || !(tokenFailed || syncError)) && <Logbook {...logbook} pages={diary.pages} pagesTotal={diary.total} timeZone={timeZone} />}
      </main>
    </>
  );
}

export default function Home({ searchParams }: { searchParams: Params }) {
  return (
    <Suspense
      fallback={
        <>
          <AppBar />
          <main className="stack">
            <LoadingStack />
            {/* Streaming swaps this fallback with a script: without JS it never goes, so the way in is here. */}
            <noscript>
              <p>Your logbook needs JavaScript to open.</p>
              <p>
                <a className="tape" href="/oauth/connect">
                  Connect Hevy
                </a>
              </p>
            </noscript>
          </main>
        </>
      }
    >
      <Connection searchParams={searchParams} />
    </Suspense>
  );
}
