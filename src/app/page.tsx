import { cookies } from "next/headers";
import Link from "next/link";
import { after, connection } from "next/server";
import { Suspense } from "react";
import { characterSvg } from "@/cast/art";
import { getLifter, markSeen, TokenRejected } from "@/lib/hevy-oauth";
import { syncLifter } from "@/lib/hevy-sync";
import { daysLeft } from "@/lib/retention";
import { SESSION_COOKIE, VERSION_COOKIE, verifySession } from "@/lib/session";
import { lifterZone } from "@/lib/entry";
import { WRITING_MS, writingSince } from "@/lib/deliveries";
import { claimFirstDiary, FIRST_DIARY_MS, firstDiaryPlan, writeFirstDiary } from "@/lib/first-diary";
import { dayHeading } from "@/lib/days";
import { TZ_COOKIE, validZone } from "@/lib/zone";
import { diaryFeed, exampleLogbook, FEED_DAYS, workoutCount } from "@/logbook/logbook";
import { AppBar, MenuLink, OutMenu } from "./app-bar";
import { ConnectHevy } from "./connect-hevy";
import { ZoneCheck } from "./zone-check";
import { ConfirmDelete } from "./confirm-delete";
import { Erased } from "./erased";
import { Bell, DiaryAnnouncer, DiaryPoll, ReadTracker } from "./diary-client";
import { bellItems, DiaryFeed, LoadingLocker, type Pending } from "./diary-view";
import { EmptyDiary, ErrorNote, ExampleStack, HevyAlert, LooseNote } from "./logbook-view";
import { RecadoButtons, TextsSwitch } from "./recado-buttons";
import { Revalidate } from "./revalidate";

const ERRORS: Record<string, string> = {
  denied: "You didn't connect Hevy. Nothing was saved.",
  state: "That sign-in link expired. Try connecting again.",
  hevy: "Hevy didn't let us in. Try connecting again.",
};

type Params = Promise<{ error?: string; erased?: string; days?: string; retry?: string }>;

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
  const cookieZone = jar.get(TZ_COOKIE)?.value;
  // Saves a real zone only (validZone falls back to UTC): pages written without a request (webhook) use it.
  after(() => markSeen(lifter.id, cookieZone && validZone(cookieZone) === cookieZone ? cookieZone : undefined).catch((err) => console.error("markSeen falhou", err)));
  const timeZone = await lifterZone(lifter.id, cookieZone);

  // First login: the first diary is written in the background. The first visit starts it; after it died (FIRST_DIARY_MS),
  // only Try again (?retry) starts it again, so an open page doesn't loop.
  const now = new Date();
  const firstRun = !lifter.diaryReadyAt && !tokenFailed && !syncError;
  let startedAt = lifter.diaryStartedAt;
  if (firstRun && (!startedAt || params.retry) && (await claimFirstDiary(lifter.id, now))) {
    startedAt = now;
    after(() => writeFirstDiary(lifter.id, timeZone).catch((err) => console.error("primeiro diário falhou", err)));
  }
  const shownDays = Math.min(Math.max(Number(params.days) || FEED_DAYS, FEED_DAYS), 10 * FEED_DAYS);
  const [feed, plan, workouts, writing] = await Promise.all([
    diaryFeed(lifter.id, shownDays),
    firstRun ? firstDiaryPlan(lifter.id, timeZone, now) : null,
    workoutCount(lifter.id),
    writingSince(lifter.id, now),
  ]);
  const timedOut = !!startedAt && now.getTime() - startedAt.getTime() > FIRST_DIARY_MS;
  const missing = plan?.days.filter((d) => !d.written) ?? [];
  const pending: Pending[] = missing.map((d, i) => ({ day: d.day, character: d.character, active: i === 0, failed: timedOut }));
  const unread = bellItems(feed.days, now, timeZone);
  // Polls while a page is on its way: the first diary, or a webhook page that lands after this render (one refresh
  // from Revalidate wouldn't catch it). The render after it lands has no poll, which stops it.
  const firstUntil = missing.length && !timedOut && startedAt ? startedAt.getTime() + FIRST_DIARY_MS + 2_000 : 0;
  const pollUntil = Math.max(firstUntil, writing ? writing.getTime() + WRITING_MS : 0);

  const menu = (
    <>
      <TextsSwitch />
      <RecadoButtons />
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

  const diary = (() => {
    // Without the history, "0 workouts" would be a lie: the notes above say why.
    if (!workouts) return tokenFailed || syncError ? null : <EmptyDiary />;
    // First login, nothing written yet: The Locker writes on the board alone.
    if (!feed.days.length && missing.length && !timedOut) return <LoadingLocker sub />;
    if (!feed.days.length && !missing.length) return <p className="after">Your gym is still taking notes.</p>;
    return <DiaryFeed days={feed.days} pending={pending} timeZone={timeZone} now={now} more={feed.more} nextDays={shownDays + FEED_DAYS} />;
  })();

  return (
    <>
      <ZoneCheck zone={timeZone} cookie={cookieZone} />
      <AppBar menu={menu} bell={<Bell items={unread} quiet={characterSvg("the-locker", "exhausted")} />} />
      <Revalidate stamp={crypto.randomUUID()} version={jar.get(VERSION_COOKIE)?.value ?? ""} />
      <ReadTracker ids={unread.map((u) => u.id)} />
      {pollUntil > 0 && <DiaryPoll until={pollUntil} />}
      {plan && <DiaryAnnouncer ready={feed.days.map((d) => dayHeading(d.day, now, timeZone))} done={!missing.length} />}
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
        {diary}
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
            <LoadingLocker />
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
