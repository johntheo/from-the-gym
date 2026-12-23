"use client";

import { useState } from "react";
import styles from "./card-actions.module.css";

type Workout = { id: string; title: string; startTime: string };
type State =
  | { at: "idle" | "checking"; message?: string }
  | { at: "preview" | "attaching"; workout: Workout; message?: string }
  | { at: "off"; message: string };

/**
 * "Add to my Hevy workout": nothing is sent until the lifter reads the preview and confirms.
 * Once Hevy says 201 (or the workout is full) the button stays off, across reloads too: a photo only comes off in the Hevy app.
 */
export function AttachToHevy({ entryId, off }: { entryId: string; off: string | null }) {
  // `off` comes from the server (no workout, or already added), so a reload keeps the button off.
  const [state, setState] = useState<State>(off ? { at: "off", message: off } : { at: "idle" });
  const url = `/entries/${entryId}/attach`;
  const error = async (res: Response) => ((await res.json().catch(() => ({}))) as { error?: string }).error ?? "Something went wrong. Try again.";

  async function check() {
    setState({ at: "checking" });
    try {
      const res = await fetch(url);
      if (res.ok) return setState({ at: "preview", workout: (await res.json()).workout });
      // 409: the workout is full, or this page is already on it.
      setState(res.status === 409 ? { at: "off", message: await error(res) } : { at: "idle", message: await error(res) });
    } catch {
      setState({ at: "idle", message: "Couldn't reach Hevy. Try again." });
    }
  }

  async function attach(workout: Workout) {
    setState({ at: "attaching", workout });
    try {
      const res = await fetch(url, { method: "POST", body: JSON.stringify({ workoutId: workout.id }) });
      if (res.status === 201) return setState({ at: "off", message: `Added to “${workout.title}” on Hevy.` });
      setState(res.status === 400 || res.status === 409 ? { at: "off", message: await error(res) } : { at: "preview", workout, message: await error(res) });
    } catch {
      setState({ at: "preview", workout, message: "Couldn't reach Hevy. Nothing was added." });
    }
  }

  const busy = state.at === "checking" || state.at === "attaching";
  return (
    <section className={styles.actions} aria-label="Add to my Hevy workout">
      {state.at === "preview" || state.at === "attaching" ? (
        <div className={styles.note}>
          <p>
            This page goes on “{state.workout.title}”,{" "}
            {new Date(state.workout.startTime).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })}.
          </p>
          <ul className={styles.warnings}>
            <li>If that workout is public, your followers will see it.</li>
            <li>To remove it later, use the Hevy app. We can&apos;t take it back.</li>
          </ul>
          <div className={styles.row}>
            <button type="button" className={styles.attach} disabled={busy} aria-busy={state.at === "attaching"} onClick={() => attach(state.workout)}>
              {state.at === "attaching" ? "Adding…" : "Add it"}
            </button>
            <button type="button" className={styles.attach} disabled={busy} onClick={() => setState({ at: "idle" })}>
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <div className={styles.row}>
          <button type="button" className={styles.attach} disabled={busy || state.at === "off"} aria-busy={state.at === "checking"} onClick={check}>
            {state.at === "checking" ? "Checking your workout…" : "Add to my Hevy workout"}
          </button>
        </div>
      )}
      <p role="status" className={styles.status}>
        {state.message}
      </p>
    </section>
  );
}
