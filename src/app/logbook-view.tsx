import Link from "next/link";
import { CAST, characterSvg, type CharacterId, type Role } from "@/cast/art";
import { FEW_WORKOUTS } from "@/cast/casting";
import type { ReactNode } from "react";

type Slip = { id?: string; character: string; role: string; text: string };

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
function SlipBody({ character, role, text }: Slip) {
  return (
    <>
      <span aria-hidden dangerouslySetInnerHTML={{ __html: characterSvg(character as CharacterId, role as Role) }} />
      <p className="who">{nameOf(character)}</p>
      <p className="text">
        <Circled text={text} />
      </p>
    </>
  );
}

/** One bilhete pinned to the Logbook board. A saved entry (with id) links to its page, where the card is downloaded and shared. */
function Bilhete(slip: Slip) {
  return (
    <li className="slip">
      {slip.id ? (
        <Link className="slip-link" href={`/entries/${slip.id}`}>
          <SlipBody {...slip} />
        </Link>
      ) : (
        <SlipBody {...slip} />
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
      <a className="tape" href="/oauth/connect">Reconnect Hevy</a>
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
export function LockerNote({ text, role, alert }: { text: string; role: Role; alert?: boolean }) {
  return (
    <div className="board" role={alert ? "alert" : "status"}>
      <ul className="slips">
        <Bilhete character="the-locker" role={role} text={text} />
      </ul>
    </div>
  );
}

/** The Logbook on the locker green. 0 workouts: the joke about nothing; 1–3: the few bilhetes plus a nudge. */
export function Logbook({ entries, workoutCount }: { entries: Slip[]; workoutCount: number }) {
  if (!workoutCount) {
    return (
      <section className="board" aria-labelledby="logbook">
        <h2 id="logbook">Your gym has nothing to say. Yet.</h2>
        <ul className="slips">
          <Bilhete
            character="the-locker"
            role="forgotten"
            text="0 workouts. I've kept your locker clean for nothing. The bench asked about you. I said you were busy."
          />
        </ul>
        <p className="after">Log one workout. We&rsquo;ll be watching.</p>
      </section>
    );
  }
  return (
    <section className="board" aria-labelledby="logbook">
      <h2 id="logbook">{entries.length ? "Your gym kept notes on you." : "Your gym is still taking notes."}</h2>
      <ul className="slips">
        {entries.map((e, i) => (
          <Bilhete key={e.id ?? i} {...e} />
        ))}
      </ul>
      {workoutCount <= FEW_WORKOUTS && <p className="after">The more you train, the more they&rsquo;ll talk.</p>}
    </section>
  );
}
