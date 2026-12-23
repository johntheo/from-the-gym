import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { cache, Suspense } from "react";
import { CardActions } from "@/cards/card-actions";
import { attachOff } from "@/lib/attach";
import { lifterEntry } from "@/lib/entry";
import { SESSION_COOKIE } from "@/lib/session";
import { dayOf, noteAt, TZ_COOKIE } from "@/lib/zone";
import { exerciseName } from "@/facts/facts";
import { AppBar } from "../../app-bar";
import { ZoneCheck } from "../../zone-check";
import { LockerNote, nameOf } from "../../logbook-view";

type Params = Promise<{ id: string }>;
// The signed-in lifter's entry, or null. Cached per request: the metadata and the page both ask.
const findEntry = cache(async (id: string) => {
  const jar = await cookies();
  return lifterEntry(jar.get(SESSION_COOKIE)?.value, id, jar.get(TZ_COOKIE)?.value);
});


export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const entry = await findEntry((await params).id);
  return { title: entry ? `${entry.kind === "note" ? "Note" : "Page"} from ${dayOf(noteAt(entry), entry.timeZone)} · From the Gym` : "Not here · From the Gym" };
}

// The card is a 1:1 PNG: paper-and-locker placeholder of the same shape while it renders.
// A preview, not the page itself: never wider than the note under it, and smaller on a wide screen.
const cardBox = { width: "100%", maxWidth: 300, height: "auto", aspectRatio: "1 / 1", display: "block", background: "var(--locker)", borderRadius: "var(--radius)", boxShadow: "var(--shadow-note)" };

// Página do diário: one saved entry as its 1:1 card, with share, downloads and "Add to my Hevy workout".
async function Entry({ params }: { params: Params }) {
  const entry = await findEntry((await params).id);
  if (!entry) notFound();
  const cookieZone = (await cookies()).get(TZ_COOKIE)?.value;
  return (
    <>
      <ZoneCheck zone={entry.timeZone} cookie={cookieZone} />
      <h1 className="entry-h">{entry.kind === "note" ? "Note" : "Page"} from {dayOf(noteAt(entry), entry.timeZone)}</h1>
      {/* eslint-disable-next-line @next/next/no-img-element -- a private, per-lifter PNG route; next/image would proxy and cache it */}
      <img src={`/entries/${entry.id}/card/1x1`} width={1080} height={1080} alt={`${nameOf(entry.character)}: ${exerciseName(entry.text)}`} style={cardBox} />
      <div className="note">
        {/* A recado has no workout: no Hevy row. */}
        <CardActions entryId={entry.id} createdAt={noteAt(entry)} timeZone={entry.timeZone} attachToHevy={entry.kind === "entry" ? { off: attachOff(entry), added: !!entry.attachedAt && entry.attachPendingMedia === null, workoutId: entry.workoutId } : undefined} />
      </div>
    </>
  );
}

export default function EntryPage({ params }: { params: Params }) {
  return (
    <>
    <AppBar back={{ href: "/", label: "Back to your Logbook" }} />
    <main className="stack" style={{ display: "flex", flexDirection: "column", gap: "var(--space-6)" }}>
      <Suspense
        fallback={
          <>
            <LockerNote role="exhausted" text="Hold on. I'm tearing your page out of the notebook. Carefully." />
            <div aria-hidden style={cardBox} />
          </>
        }
      >
        <Entry params={params} />
      </Suspense>
    </main>
    </>
  );
}
