import type { Metadata } from "next";
import { LockerNote } from "./logbook-view";

export const metadata: Metadata = { title: "Not here · From the Gym" };

export default function NotFound() {
  return (
    <main style={{ display: "flex", flexDirection: "column", gap: "var(--space-6)" }}>
      <h1>Not here</h1>
      <LockerNote role="noir" text="Nothing on this shelf. I checked every one. Twice." />
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- a <Link> out of a rewritten 404 loads / twice (2 calls to Hevy). */}
      <a href="/" style={{ alignSelf: "flex-start" }}>
        Back to the start
      </a>
    </main>
  );
}
