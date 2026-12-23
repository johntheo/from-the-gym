import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { lifterZone } from "@/lib/entry";
import { getLifter } from "@/lib/hevy-oauth";
import { SESSION_COOKIE, verifySession } from "@/lib/session";
import { TZ_COOKIE } from "@/lib/zone";
import { recados } from "@/logbook/logbook";
import { AppBar } from "../app-bar";
import { LoadingStack, LooseNote, NoteStack } from "../logbook-view";
import { RecadoButtons } from "../recado-buttons";

export const metadata: Metadata = { title: "Notes left for you · From the Gym" };

type Params = Promise<{ since?: string }>;

/**
 * The caixa de recados: what the gym said while the lifter was away. A push notification opens it. No call to Hevy here.
 * "new" = after `since`, the lastSeenAt the home read before markSeen (its menu links here with it); from a push, lastSeenAt itself.
 */
export async function Notes({ searchParams }: { searchParams: Params }) {
  const jar = await cookies();
  const lifterId = verifySession(jar.get(SESSION_COOKIE)?.value);
  const lifter = lifterId ? await getLifter(lifterId) : null;
  if (!lifter) redirect("/");
  const since = Number((await searchParams).since);
  const [inbox, timeZone] = await Promise.all([recados(lifter.id), lifterZone(lifter.id, jar.get(TZ_COOKIE)?.value)]);
  return (
    <>
      <div className="note">
        <RecadoButtons />
      </div>
      {inbox.length ? <NoteStack notes={inbox} timeZone={timeZone} since={Number.isFinite(since) && since > 0 ? new Date(since) : lifter.lastSeenAt} /> : <LooseNote role="forgotten" text="No notes yet. When your gym misses you, it'll leave one here." />}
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
