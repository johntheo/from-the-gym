import type { Metadata } from "next";
import { AppBar } from "./app-bar";
import { LockerNote } from "./logbook-view";

export const metadata: Metadata = { title: "Not here · From the Gym" };

export default function NotFound() {
  return (
    <>
    <AppBar />
    <main className="stack">
      <h1>Not here</h1>
      <LockerNote role="noir" text="Nothing on this shelf. I checked every one. Twice." />
      <p>
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- a <Link> out of a rewritten 404 loads / twice (2 calls to Hevy). */}
        <a href="/">Back to the start</a>
      </p>
    </main>
    </>
  );
}
