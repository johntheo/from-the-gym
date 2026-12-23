import Link from "next/link";
import { CAST, characterSvg, type CharacterId, type Role } from "@/cast/art";
import { FEW_WORKOUTS } from "@/cast/casting";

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

/** One bilhete: the character's doodle (our own rough.js SVG, no user input), who wrote it, and the entry.
 * A saved entry (with id) links to its page, where the card is downloaded and shared. */
function Bilhete({ id, character, role, text }: Slip) {
  const body = (
    <>
      <span aria-hidden dangerouslySetInnerHTML={{ __html: characterSvg(character as CharacterId, role as Role) }} />
      <p className="who">{nameOf(character)}</p>
      <p className="text">
        <Circled text={text} />
      </p>
    </>
  );
  return (
    <li className="slip">
      {id ? (
        <Link className="slip-link" href={`/entries/${id}`}>
          {body}
        </Link>
      ) : (
        body
      )}
    </li>
  );
}

/** The Locker speaks for the app in the loading and error states. */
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
