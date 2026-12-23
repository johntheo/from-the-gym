import Link from "next/link";
import { CAST, characterSvg, type CharacterId, type Role } from "@/cast/art";
import type { ReactNode } from "react";
import { dayLabel } from "@/lib/zone";
import { ConnectHevy } from "./connect-hevy";

/** `sub`: the line under the name; a saved page shows its date there. `timeZone`: the lifter's, so the date matches the card (src/lib/zone). */
type Slip = { id?: string; character: string; role: string; text: string; createdAt?: Date; sub?: ReactNode; timeZone?: string };

export const nameOf = (id: string) => CAST.find((c) => c.id === id)?.name ?? id;


// shortcut: circles the first standalone number (skips ordinals like "19th"), usually the fact's number; store the number with the entry if the LLM keeps leading with dates.
export function Circled({ text }: { text: string }) {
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

/** One bilhete in the stack (the example, The Locker's notes). The diary's own notes are NoteCards (diary-view). */
function Bilhete({ stamp, ...slip }: Slip & { stamp?: string }) {
  return (
    <li className="slip">
      {stamp && <p className="tape stamp">{stamp}</p>}
      <SlipBody {...slip} />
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

/** No workouts yet: the joke about nothing, and what to do. */
export function EmptyDiary() {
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
      <p className="after">Log one workout in Hevy. Your first page lands here the same day.</p>
      <p className="after">
        <Link href="/example">Read an example diary</Link>
      </p>
    </section>
  );
}
