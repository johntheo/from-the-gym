import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { SESSION_COOKIE, verifySession } from "@/lib/session";
import { recados } from "@/logbook/logbook";
import { AppBar } from "../app-bar";
import { LoadingStack, LooseNote, NoteStack } from "../logbook-view";
import { RecadoButtons } from "../recado-buttons";

export const metadata: Metadata = { title: "Notes left for you · From the Gym" };

/** The caixa de recados: what the gym said while the lifter was away. A push notification opens it. No call to Hevy here. */
export async function Notes() {
  const lifterId = verifySession((await cookies()).get(SESSION_COOKIE)?.value);
  if (!lifterId) redirect("/");
  const inbox = await recados(lifterId);
  return (
    <>
      <div className="note">
        <RecadoButtons />
      </div>
      {inbox.length ? <NoteStack notes={inbox} /> : <LooseNote role="forgotten" text="No notes yet. When your gym misses you, it'll leave one here." />}
    </>
  );
}

export default function NotesPage() {
  return (
    <>
      <AppBar back={{ href: "/", title: "Notes left for you" }} />
      <main className="stack">
        <Suspense fallback={<LoadingStack />}>
          <Notes />
        </Suspense>
      </main>
    </>
  );
}
