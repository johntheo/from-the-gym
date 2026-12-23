"use client";

import { LockerNote } from "./logbook-view";

// Erro no servidor (ex.: banco fora do ar): o Locker avisa, sem mostrar a mensagem interna.
export default function ErrorPage({ retry }: { error: Error; retry: () => void }) {
  return (
    <main>
      <h1>From the Gym</h1>
      <LockerNote alert role="ex" text="Something broke back here. Not your fault. Give me a minute and try again." />
      <p>
        <button type="button" className="tape" onClick={() => retry()}>
          Try again
        </button>
      </p>
    </main>
  );
}
