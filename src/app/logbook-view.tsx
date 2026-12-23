import { CAST, characterSvg, type CharacterId, type Role } from "@/cast/art";
import { FEW_WORKOUTS } from "@/logbook/logbook";

type Slip = { character: string; role: string; text: string };

const nameOf = (id: string) => CAST.find((c) => c.id === id)?.name ?? id;

/** One bilhete: the character's doodle (our own rough.js SVG, no user input), who wrote it, and the entry. */
function Bilhete({ character, role, text }: Slip) {
  return (
    <li className="slip">
      <span aria-hidden dangerouslySetInnerHTML={{ __html: characterSvg(character as CharacterId, role as Role) }} />
      <p className="who">— {nameOf(character)}</p>
      <p className="text">{text}</p>
    </li>
  );
}

/** The Logbook on the green board. 0 workouts: the joke about nothing; 1–3: the few bilhetes plus a nudge. */
export function Logbook({ entries, workoutCount }: { entries: Slip[]; workoutCount: number }) {
  if (!workoutCount) {
    return (
      <section className="board" aria-labelledby="logbook">
        <p id="logbook" className="hand">Your gym has nothing to say. Yet.</p>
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
      <p id="logbook" className="hand">{entries.length ? "The equipment kept notes on you." : "Your gym is still taking notes."}</p>
      <ul className="slips">
        {entries.map((e, i) => (
          <Bilhete key={i} {...e} />
        ))}
      </ul>
      {workoutCount <= FEW_WORKOUTS && <p className="after">The more you train, the more they&rsquo;ll talk.</p>}
    </section>
  );
}
