import Link from "next/link";
import type { CSSProperties } from "react";
import { CardActions, PlaneIcon } from "@/cards/card-actions";
import { characterSvg, type CharacterId, type Role } from "@/cast/art";
import { attachOff } from "@/lib/attach";
import { dayHeading, writingAbout } from "@/lib/days";
import type { DiaryDay } from "@/logbook/logbook";
import { Handwriting, type BellItem } from "./diary-client";
import { Circled, nameOf } from "./logbook-view";
import { Sheet } from "./sheet";

// The diary by day (docs/design/diary/README.md): a section per day with a handwritten heading, its notes on the green.

type Note = DiaryDay["notes"][number];
const TILTS = ["-1.4deg", "1.4deg", "-.6deg", "1deg"];
// "7:40 PM" never splits from its dot or its PM, on any width.
const time = (d: Date, timeZone: string) => d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone }).replace(/\s/g, "\u00a0");

/** "Chest Day · 7:40 PM" (the dot goes with the time when it wraps) for a workout's page, "Left in your locker · 9:12 PM" for a recado. */
export function noteMeta(n: Note, timeZone: string) {
  if (n.kind === "note") return `Left in your locker ·\u00a0${time(n.createdAt, timeZone)}`;
  return `${n.title || "Your logbook"} ·\u00a0${time(n.startTime ?? n.createdAt, timeZone)}`;
}

/** The pen line under a day's heading. */
const Underline = () => (
  <svg viewBox="0 0 100 8" preserveAspectRatio="none" aria-hidden>
    <path d="M1 5 C20 3 45 6.5 70 4.2 S94 3.6 99 4.8" />
  </svg>
);

/** One note: doodle, who and when, the text, Share. Unread: the "new" tape, and the read tracker watches it (data-unread). */
function NoteCard({ note, i, day, timeZone }: { note: Note; i: number; day: string; timeZone: string }) {
  const name = nameOf(note.character);
  const unread = !note.readAt;
  const recado = note.kind === "note";
  return (
    <li
      id={note.id}
      tabIndex={-1}
      className={recado ? "slip recado" : "slip"}
      data-unread={unread ? "" : undefined}
      aria-labelledby={`${note.id}-who`}
      style={{ "--tilt": TILTS[i % TILTS.length] } as CSSProperties}
    >
      {unread && (
        <span className="new" aria-hidden>
          new
        </span>
      )}
      <span aria-hidden dangerouslySetInnerHTML={{ __html: characterSvg(note.character as CharacterId, note.role as Role) }} />
      <p className="who" id={`${note.id}-who`}>
        {name}
        {unread && <span className="sr-only">, unread</span>}
        {/* The note on its own page (the one its share card and push link to). */}
        <Link className="sub" href={`/entries/${note.id}`} prefetch={false}>
          {noteMeta(note, timeZone)}
        </Link>
      </p>
      <p className="text">
        <Circled text={note.text} />
      </p>
      <div className="slip-foot">
        <Sheet
          title={recado ? "Send this note" : "Send this page"}
          label={`Share ${name}'s ${recado ? "note" : "page"}`}
          buttonClass="share-link"
          button={
            <>
              <PlaneIcon />
              <span>Share</span>
            </>
          }
          lazy
          event={recado ? "note_share_open" : "share_open"}
        >
          <CardActions
            entryId={note.id}
            createdAt={note.createdAt}
            caption={
              <>
                {name} · {day}
              </>
            }
            sub={recado ? "A note left in your locker. Story card, 9:16." : undefined}
            // Add to Hevy only on a workout's page.
            attachToHevy={recado ? undefined : { off: attachOff(note), added: !!note.attachedAt && note.attachPendingMedia === null, workoutId: note.workoutId }}
          />
        </Sheet>
      </div>
    </li>
  );
}

/** A day the first diary hasn't written yet: a dashed outline in the writer's name. Failed (timed out): Try again. */
export type Pending = { day: string; character: string; active: boolean; failed: boolean };

function PendingNote({ p, heading, about }: { p: Pending; heading: string; about: string }) {
  return (
    <div className="ph" role="group" aria-label={`${heading}: ${p.failed ? "the pen dropped" : "still being written"}`}>
      <p className="who">{nameOf(p.character)}</p>
      {p.failed ? (
        <>
          <p className="hand">Dropped the pen on {about}. Give it a second go?</p>
          {/* A full reload that writes this day again (the first diary, if it died, only writes the days still missing). */}
          <a className="tape" href={`/?retry=${p.day}`}>
            Try again
          </a>
        </>
      ) : p.active ? (
        <Handwriting className="hand" phrases={[`Still writing about ${about}…`]} />
      ) : (
        <p className="hand waiting" aria-hidden>
          Waiting for the pen.
        </p>
      )}
    </div>
  );
}

/**
 * The diary: newest day first, a day without notes doesn't show. `pending`: first-login days still being written,
 * in their place among the others. `more`: older days exist ("Earlier days" shows `nextDays`).
 */
export function DiaryFeed({ days, pending = [], timeZone, now, more, nextDays }: { days: DiaryDay[]; pending?: Pending[]; timeZone: string; now: Date; more?: boolean; nextDays?: number }) {
  const sections: { day: string; notes?: Note[]; pending?: Pending }[] = [
    ...days,
    ...pending.filter((p) => !days.some((d) => d.day === p.day)).map((p) => ({ day: p.day, pending: p })),
  ].sort((a, b) => (a.day < b.day ? 1 : -1));
  let i = 0;
  return (
    <>
      {sections.map((s) => {
        const heading = dayHeading(s.day, now, timeZone);
        const id = `day-${s.day}`;
        return (
          <section key={s.day} className={s.pending ? "day pending" : "day"} aria-labelledby={id}>
            <h2 className="day-h" id={id}>
              {heading}
              <Underline />
            </h2>
            {s.pending ? (
              <PendingNote p={s.pending} heading={heading} about={writingAbout(s.day, now, timeZone)} />
            ) : (
              <ol className="slips day-notes">
                {s.notes?.map((n) => (
                  <NoteCard key={n.id} note={n} i={i++} day={heading} timeZone={timeZone} />
                ))}
              </ol>
            )}
          </section>
        );
      })}
      {more && (
        <p className="after">
          <Link href={`/?days=${nextDays}`} scroll={false} replace>
            Earlier days
          </Link>
        </p>
      )}
    </>
  );
}

/** The bell's rows: every unread note on the diary, newest day first. The first sentence only. */
export function bellItems(days: DiaryDay[], now: Date, timeZone: string): BellItem[] {
  return days.flatMap((d) =>
    d.notes
      .filter((n) => !n.readAt)
      .map((n) => ({
        id: n.id,
        art: characterSvg(n.character as CharacterId, n.role as Role),
        name: nameOf(n.character),
        day: dayHeading(d.day, now, timeZone),
        first: n.text.split(/(?<=[.!?])\s/)[0],
        kind: n.kind,
      })),
  );
}

const PHRASES = ["Reading your logbook…", "Counting every set…", "Asking the bench about you…"];

/** Loading: The Locker handwrites on the board. `sub`: the first visit's line about how long it takes. */
export function LoadingLocker({ sub }: { sub?: boolean }) {
  return (
    <section className="locker-load" aria-labelledby="locker-load">
      <h2 id="locker-load" className="sr-only">
        Writing your diary
      </h2>
      <p className="tag">
        <span className="mini" aria-hidden dangerouslySetInnerHTML={{ __html: characterSvg("the-locker", "noir") }} />
        <span>The Locker</span>
      </p>
      <p className="phrase">
        <Handwriting phrases={PHRASES} />
      </p>
      <p className="sr-only" role="status">
        Your gym is reading your logbook.
      </p>
      {sub && <p className="sub">First visit takes about a minute. Your days show up here as they&rsquo;re written.</p>}
    </section>
  );
}
