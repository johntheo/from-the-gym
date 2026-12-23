import type { Metadata } from "next";
import { exampleLogbook } from "@/logbook/logbook";
import { AppBar, OutMenu } from "../app-bar";
import { ExampleStack } from "../logbook-view";

export const metadata: Metadata = {
  title: "Example diary · From the Gym",
  description: "What your gym would write about January Ghost, a made-up lifter.",
};

// Example diary: the January Ghost persona, ready-made text, no attach button.
export default function Example() {
  return (
    <>
    <AppBar menu={<OutMenu />} menuTitle="From the Gym" />
    <main className="stack">
      <h1>January Ghost</h1>
      <p className="subtitle">8 workouts in January. Then the gym started talking.</p>
      <ExampleStack entries={exampleLogbook()} />
      <h2>Want yours?</h2>
      <p>
        <a className="tape" href="/oauth/connect">Connect Hevy</a>
      </p>
    </main>
    </>
  );
}
