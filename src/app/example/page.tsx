import type { Metadata } from "next";
import Link from "next/link";
import { januaryGhost } from "@/facts/personas/january-ghost";
import { exampleLogbook } from "@/logbook/logbook";
import { AppBar } from "../app-bar";
import { Logbook } from "../logbook-view";

export const metadata: Metadata = {
  title: "Example diary · From the Gym",
  description: "What your gym would write about January Ghost, a made-up lifter.",
};

// Example diary: the January Ghost persona, ready-made text, no attach button.
export default function Example() {
  return (
    <>
    <AppBar />
    <main className="stack">
      <h1>January Ghost</h1>
      <p className="subtitle">8 workouts in January. Then the gym started talking.</p>
      <p className="tape stamp">Example, not real data</p>
      <Logbook entries={exampleLogbook()} workoutCount={januaryGhost.workouts.length} />
      <h2>Want yours?</h2>
      <p>
        <a className="tape" href="/oauth/connect">Connect Hevy</a>
      </p>
      <footer>
        <Link href="/">Back</Link>
        <Link href="/privacy">Privacy</Link>
      </footer>
    </main>
    </>
  );
}
