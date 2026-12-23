"use client";

import { track } from "@vercel/analytics";
import { useEffect, useId, useRef, useState } from "react";
import styles from "./card-actions.module.css";

type Workout = { id: string; title: string; startTime: string };
type State =
  | { at: "idle" | "checking"; message?: string }
  | { at: "preview" | "attaching"; workout: Workout; message?: string }
  | { at: "off"; message: string; added?: boolean };

// Lifter-facing date in the app's language, with the time: two workouts on one day stay apart.
const when = (iso: string) =>
  new Date(iso).toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

/** The workout's page on Hevy's site; on a phone with Hevy installed, the app opens it. */
export const hevyWorkoutUrl = (workoutId: string) => `https://hevy.com/workout/${encodeURIComponent(workoutId)}`;

/**
 * "Add to my Hevy workout": nothing is sent until the lifter reads the preview and confirms.
 * Once Hevy says 201 (or the workout is full) the button stays off, across reloads too: a photo only comes off in the Hevy app.
 */
export function AttachToHevy({ entryId, off, added = false, workoutId }: { entryId: string; off: string | null; added?: boolean; workoutId?: string | null }) {
  // `off` comes from the server (no workout, or already added), so a reload keeps the button off.
  // Saved as added: the stamp says it, so no status line repeating it.
  const [state, setState] = useState<State>(off ? { at: "off", message: added ? "" : off, added } : { at: "idle" });
  // The clicked button unmounts: move focus to what replaced it, so a screen reader hears the preview or the result.
  const focusTo = useRef<"preview" | "status" | null>(null);
  const statusId = useId();
  const preview = useRef<HTMLParagraphElement>(null);
  const status = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (focusTo.current) (focusTo.current === "preview" ? preview : status).current?.focus();
    focusTo.current = null;
  }, [state.at]);
  const url = `/entries/${entryId}/attach`;
  const error = async (res: Response) => ((await res.json().catch(() => ({}))) as { error?: string }).error ?? "Something went wrong. Try again.";

  async function check() {
    setState({ at: "checking" });
    try {
      const res = await fetch(url);
      if (res.ok) {
        focusTo.current = "preview";
        return setState({ at: "preview", workout: (await res.json()).workout });
      }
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
      focusTo.current = "status";
      track("add_to_hevy", { result: res.status === 201 ? "ok" : "error" });
      if (res.status === 201) return setState({ at: "off", added: true, message: `Added to “${workout.title}”.` });
      // 400/409: full or already there. 413/415: same card, same answer; the message says to add it by hand.
      setState([400, 409, 413, 415].includes(res.status) ? { at: "off", message: await error(res) } : { at: "preview", workout, message: await error(res) });
    } catch {
      track("add_to_hevy", { result: "error" });
      focusTo.current = "status";
      setState({ at: "preview", workout, message: "Couldn't reach Hevy. Nothing was added." });
    }
  }

  const busy = state.at === "checking" || state.at === "attaching";
  const statusLine = (
    <p role="status" id={statusId} className={styles.status} ref={status} tabIndex={-1}>
      {state.message}
    </p>
  );
  return (
    <section className={styles.actions} aria-label="Add to my Hevy workout">
      {state.at === "preview" || state.at === "attaching" ? (
        <div className={styles.note}>
          <p ref={preview} tabIndex={-1}>
            This page goes on “{state.workout.title}”, {when(state.workout.startTime)}.
          </p>
          <ul className={styles.warnings}>
            <li>If that workout is public, your followers will see it.</li>
            <li>To remove it later, use the Hevy app. We can&apos;t take it back.</li>
          </ul>
          <div className={styles.row}>
            <button type="button" className={styles.share} disabled={busy} aria-busy={state.at === "attaching"} onClick={() => attach(state.workout)}>
              {state.at === "attaching" ? "Adding…" : "Add it"}
            </button>
            <button type="button" className={styles.cancel} disabled={busy} onClick={() => setState({ at: "idle" })}>
              Cancel
            </button>
          </div>
          {statusLine}
        </div>
      ) : (
        <>
          {state.at === "off" && state.added ? (
            <p className={styles.onHevy}>On your Hevy workout</p>
          ) : (
            <div className={styles.row}>
              {/* Off stays in the Tab order (aria-disabled, not disabled) so a screen reader hears why, from the status line. */}
              <button
                type="button"
                className={styles.attach}
                disabled={busy}
                aria-disabled={state.at === "off" || undefined}
                aria-describedby={state.at === "off" ? statusId : undefined}
                aria-busy={state.at === "checking"}
                onClick={state.at === "off" ? undefined : check}
              >
                {state.at === "checking" ? "Checking your workout…" : "Add to my Hevy workout"}
              </button>
            </div>
          )}
          {statusLine}
          {state.at === "off" && state.added && workoutId && (
            <a
              className={styles.download}
              href={hevyWorkoutUrl(workoutId)}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => track("open_in_hevy")}
            >
              Open in Hevy
              <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                <path d="M7.2 16.8C10.4 13.6 13.6 10.4 16.9 7.1M9 6.9c2.6.2 5.2.1 7.9.2.1 2.7 0 5.3.2 7.9" />
              </svg>
              <span className="sr-only">(opens in a new tab)</span>
            </a>
          )}
        </>
      )}
    </section>
  );
}
