"use client";

import { AppBar } from "./app-bar";
import { LockerNote } from "./logbook-view";

// Erro no servidor (ex.: banco fora do ar): o Locker avisa, sem mostrar a mensagem interna.
export default function ErrorPage({ retry }: { error: Error; retry: () => void }) {
  return (
    <>
    <AppBar />
    <main className="stack">
      <h1 className="sr-only">From the Gym</h1>
      <LockerNote alert role="ex" sub="Something broke" text="Something broke back here. Not your fault. Give me a minute and try again." />
      <p>
        <button type="button" className="tape" onClick={() => retry()}>
          Try again
        </button>
      </p>
    </main>
    </>
  );
}
