import Link from "next/link";
import { CardActions, PlaneIcon } from "@/cards/card-actions";
import { CAST, characterSvg, type CharacterId, type Role } from "@/cast/art";
import { FEW_WORKOUTS } from "@/cast/casting";
import type { ReactNode } from "react";
import { dayLabel } from "@/lib/zone";
import { ConnectHevy } from "./connect-hevy";
import { LocalDay } from "./local-day";
import { Sheet } from "./sheet";

/** `sub`: the line under the name; a saved page shows its date there. `timeZone`: the lifter's, so the date matches the card (src/lib/zone). */
type Slip = { id?: string; character: string; role: string; text: string; createdAt?: Date; sub?: ReactNode; timeZone?: string };

export const nameOf = (id: string) => CAST.find((c) => c.id === id)?.name ?? id;


// shortcut: circles the first standalone number (skips ordinals like "19th"), usually the fact's number; store the number with the entry if the LLM keeps leading with dates.
function Circled({ text }: { text: string }) {
  const m = /(?<![\w.,])\d+(?:[.,]\d+)*(?!\w|[.,]\d)/.exec(text);
  if (!m) return text;
  return (
    <>
      {text.slice(0, m.index)}
      <span className="circ">{m[0]}</span>
      {text.slice(m.index + m[0].length)}
    </>
  );
}

/** The character's doodle (our own rough.js SVG, no user input), who wrote it, and the entry. */
function SlipBody({ character, role, text, createdAt, sub, timeZone }: Slip) {
  const line = sub ?? (createdAt && dayLabel(createdAt, timeZone));
  return (
    <>
      <span aria-hidden dangerouslySetInnerHTML={{ __html: characterSvg(character as CharacterId, role as Role) }} />
      <p className="who">
        {nameOf(character)}
        {line && <span className="sub">{line}</span>}
      </p>
      <p className="text">
        <Circled text={text} />
      </p>
    </>
  );
}

/** One bilhete in the stack. A saved page (with id and date) gets Share, which opens its share sheet. */
function Bilhete({ stamp, ...slip }: Slip & { stamp?: string }) {
  const name = nameOf(slip.character);
  return (
    <li className="slip">
      {stamp && <p className="tape stamp">{stamp}</p>}
      <SlipBody {...slip} />
      {slip.id && slip.createdAt && (
        <div className="slip-foot">
          <Sheet title="Send this page" label={`Share ${name}'s page`} buttonClass="share-link" button={<><PlaneIcon /><span>Share</span></>} lazy event="share_open">
            <CardActions entryId={slip.id} createdAt={slip.createdAt} caption={<>{name} · {slip.sub ?? dayLabel(slip.createdAt, slip.timeZone)}</>} />
          </Sheet>
        </div>
      )}
    </li>
  );
}

/** A loose note from The Locker on the notebook, outside the board (one-off notices). */
export function LooseNote({ role, text }: { role: Role; text: string }) {
  return (
    <div className="note small">
      <SlipBody character="the-locker" role={role} text={text} />
    </div>
  );
}

/**
 * A note from The Locker with a title. A region, not role="alert": it's in the server HTML, so a live
 * region wouldn't be announced on load. It comes first in the page, and so does its button in the Tab order.
 */
function TitledNote({ id, title, role, text, danger, children }: { id: string; title: string; role: Role; text: string; danger?: boolean; children?: ReactNode }) {
  return (
    <section className={danger ? "note alert" : "note"} role="region" aria-labelledby={id}>
      <h2 id={id}>{title}</h2>
      <SlipBody character="the-locker" role={role} text={text} />
      {children}
    </section>
  );
}

/** Hevy refused the token: reconnect, or retention deletes everything. */
export function HevyAlert({ daysLeft }: { daysLeft: number }) {
  return (
    <TitledNote
      id="hevy-alert"
      title="HEVY DISCONNECTED"
      role="needy"
      text={`Hevy stopped letting us in. Reconnect, or everything here is deleted within ${daysLeft} ${daysLeft === 1 ? "day" : "days"}.`}
      danger
    >
      <ConnectHevy source="reconnect">Reconnect Hevy</ConnectHevy>
    </TitledNote>
  );
}

/** A server-rendered error (OAuth or sync failed): same titled note, without the danger border. */
export function ErrorNote({ id, title, text, children }: { id: string; title: string; text: string; children?: ReactNode }) {
  return (
    <TitledNote id={id} title={title} role="ex" text={text}>
      {children}
    </TitledNote>
  );
}

/** The Locker speaks for the app in the loading state and the client error boundary (inserted live, so role="alert" is announced). */
export function LockerNote({ text, role, sub, alert }: { text: string; role: Role; sub?: string; alert?: boolean }) {
  return (
    <div role={alert ? "alert" : "status"}>
      <ul className="slips">
        <Bilhete character="the-locker" role={role} text={text} sub={sub} />
      </ul>
    </div>
  );
}

/** Loading: The Locker reads, and two dashed outlines hold the place of the bilhetes to come. */
export function LoadingStack() {
  return (
    <>
      <LockerNote role="noir" sub="Reading…" text="Your gym is reading your logbook. Every set. Every skipped Monday." />
      <div className="ghost" aria-hidden />
      <div className="ghost" aria-hidden />
    </>
  );
}

/** Logged out: the example diary as bilhetes. The first one carries the stamp; `after` goes right under it (copy and Connect). */
export function ExampleStack({ entries, after }: { entries: Slip[]; after?: ReactNode }) {
  const [first, ...rest] = entries.map((e) => ({ ...e, sub: "From an example diary" }));
  return (
    <>
      <ul className="slips">{first && <Bilhete {...first} stamp="Example, not real data" />}</ul>
      {after}
      <ul className="slips">
        {rest.map((e, i) => (
          <Bilhete key={i} {...e} />
        ))}
      </ul>
    </>
  );
}

/**
 * The Logbook: bilhetes stacked on the locker green. Pages from workouts (webhook) on top, newest first, each with its
 * day in the lifter's zone; the first trio ("Your first page") at the end. 0 workouts: the joke about nothing; 1–3: a nudge.
 * `pagesTotal`: how many pages exist, when only the newest are passed.
 */
export function Logbook({ entries, workoutCount, pages = [], pagesTotal = pages.length, timeZone }: { entries: Slip[]; workoutCount: number; pages?: Slip[]; pagesTotal?: number; timeZone?: string }) {
  if (!workoutCount) {
    return (
      <section aria-labelledby="logbook">
        <h2 id="logbook" className="sr-only">Your gym has nothing to say. Yet.</h2>
        <ul className="slips">
          <Bilhete
            character="the-locker"
            role="forgotten"
            sub="Waiting"
            text="0 workouts. I've kept your locker clean for nothing. The bench asked about you. I said you were busy."
          />
        </ul>
        <p className="after">Log one workout in Hevy. We&rsquo;ll be watching.</p>
        <p className="after">
          <Link href="/example">Read an example diary</Link>
        </p>
      </section>
    );
  }
  return (
    <section aria-label="Your Logbook">
      {!entries.length && !pages.length && <p className="after">Your gym is still taking notes.</p>}
      {pages.length > 0 && (
        <ul className="slips">
          {pages.map((p) => (
            <Bilhete key={p.id} {...p} timeZone={timeZone} sub={p.createdAt && <LocalDay date={p.createdAt} timeZone={timeZone} />} />
          ))}
        </ul>
      )}
      {pagesTotal > pages.length && <p className="after">Showing your {pages.length} newest pages.</p>}
      <ul className="slips">
        {entries.map((e, i) => (
          // Written together on the first visit: their date is the visit's, not a workout's.
          <Bilhete key={e.id ?? i} {...e} sub="Your first page" />
        ))}
      </ul>
      {workoutCount <= FEW_WORKOUTS && <p className="after">The more you train, the more they&rsquo;ll talk.</p>}
    </section>
  );
}

/** Recados (notes) as bilhetes, newest first. A recado has no page or card, so no Share. */
export function NoteStack({ notes, since, timeZone }: { notes: { id: string; character: string; text: string; createdAt: Date }[]; since: Date; timeZone?: string }) {
  return (
    <ul className="slips">
      {notes.map((n) => (
        <Bilhete key={n.id} character={n.character} role="needy" text={n.text} sub={n.createdAt > since ? `${dayLabel(n.createdAt, timeZone)} · new` : dayLabel(n.createdAt, timeZone)} />
      ))}
    </ul>
  );
}
