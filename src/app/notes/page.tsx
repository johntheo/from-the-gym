import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { lifterZone } from "@/lib/entry";
import { getLifter } from "@/lib/hevy-oauth";
import { NOTES_READ_COOKIE, notesReadAt } from "@/lib/notes-read";
import { SESSION_COOKIE, verifySession } from "@/lib/session";
import { TZ_COOKIE } from "@/lib/zone";
import { recados } from "@/logbook/logbook";
import { AppBar } from "../app-bar";
import { LoadingStack, LooseNote, NoteStack } from "../logbook-view";
import { MarkNotesRead, RecadoButtons } from "../recado-buttons";
import { Revalidate } from "../revalidate";
import { ZoneCheck } from "../zone-check";

export const metadata: Metadata = { title: "Notes left for you · From the Gym" };

type Params = Promise<{ since?: string }>;

/**
 * The caixa de recados: what the gym said while the lifter was away. A push notification opens it. No call to Hevy here.
 * "new" = after `since` (the home's menu links here with what it counted from; from a push, lastSeenAt) and after the last read here
 * (cookie, set once this page shows): so reading clears it, and a reloaded ?since= can't keep them new.
 */
export async function Notes({ searchParams }: { searchParams: Params }) {
  const jar = await cookies();
  const lifterId = verifySession(jar.get(SESSION_COOKIE)?.value);
  const lifter = lifterId ? await getLifter(lifterId) : null;
  if (!lifter) redirect("/");
  const { since } = await searchParams;
  const [inbox, timeZone] = await Promise.all([recados(lifter.id), lifterZone(lifter.id, jar.get(TZ_COOKIE)?.value)]);
  return (
    <>
      <Revalidate stamp={crypto.randomUUID()} />
      <ZoneCheck zone={timeZone} cookie={jar.get(TZ_COOKIE)?.value} />
      <div className="note">
        <RecadoButtons />
      </div>
      {inbox.length > 0 && <MarkNotesRead at={inbox[0].createdAt.getTime()} />}
      {inbox.length ? <NoteStack notes={inbox} timeZone={timeZone} since={notesReadAt(since ?? lifter.lastSeenAt, jar.get(NOTES_READ_COOKIE)?.value)} /> : <LooseNote role="forgotten" text="No notes yet. When your gym misses you, it'll leave one here." />}
    </>
  );
}

export default function NotesPage({ searchParams }: { searchParams: Params }) {
  return (
    <>
      <AppBar back={{ href: "/", title: "Notes left for you" }} />
      <main className="stack">
        <Suspense fallback={<LoadingStack />}>
          <Notes searchParams={searchParams} />
        </Suspense>
      </main>
    </>
  );
}
