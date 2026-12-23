import Link from "next/link";
import { LockerNote } from "../../logbook-view";

export default function EntryNotFound() {
  return (
    <main style={{ display: "flex", flexDirection: "column", gap: "var(--space-6)" }}>
      <h1>Not here</h1>
      <LockerNote role="noir" text="This page isn't in your diary. I checked every shelf. Twice." />
      <Link href="/" style={{ alignSelf: "flex-start" }}>
        Back to your Logbook
      </Link>
    </main>
  );
}
