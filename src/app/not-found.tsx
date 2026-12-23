import type { Metadata } from "next";
import Link from "next/link";
import { LockerNote } from "./logbook-view";

export const metadata: Metadata = { title: "Not here · From the Gym" };

export default function NotFound() {
  return (
    <main style={{ display: "flex", flexDirection: "column", gap: "var(--space-6)" }}>
      <h1>Not here</h1>
      <LockerNote role="noir" text="Nothing on this shelf. I checked every one. Twice." />
      <Link href="/" style={{ alignSelf: "flex-start" }}>
        Back to the start
      </Link>
    </main>
  );
}
