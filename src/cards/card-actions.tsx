"use client";

import localFont from "next/font/local";
import { useState } from "react";
import type { CardFormat } from "./card";
import styles from "./card-actions.module.css";

const typewriter = localFont({ src: "./fonts/SpecialElite.ttf", display: "swap" });

const LABELS: Record<CardFormat, string> = { "1x1": "1:1 · Hevy", "9x16": "9:16 · Story" };

/** Download and share (Web Share API) buttons for one saved entry's cards. Used by the Logbook and the entry page. */
export function CardActions({ entryId, formats = ["1x1", "9x16"] }: { entryId: string; formats?: CardFormat[] }) {
  const [error, setError] = useState("");

  async function share(url: string, name: string) {
    setError("");
    try {
      // shortcut: fetches on tap, so a slow render can outlive iOS's user-activation window; prefetch on mount if that bites.
      const blob = await (await fetch(url)).blob();
      const file = new File([blob], name, { type: "image/png" });
      if (navigator.canShare?.({ files: [file] })) return await navigator.share({ files: [file], title: "From the Gym" });
      // No file sharing here (most desktops): hand over the file instead.
      const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: name });
      a.click();
      URL.revokeObjectURL(a.href);
    } catch (err) {
      if ((err as Error).name !== "AbortError") setError("Couldn't share that page. Try Download.");
    }
  }

  return (
    <div className={`${styles.actions} ${typewriter.className}`}>
      {formats.map((format) => {
        const url = `/entries/${entryId}/card/${format}`;
        const name = `from-the-gym-${format}.png`;
        return (
          <div key={format} className={styles.row} role="group" aria-label={LABELS[format]}>
            <span className={styles.label}>{LABELS[format]}</span>
            <a className={styles.slip} href={url} download={name}>
              Download
            </a>
            <button type="button" className={styles.slip} onClick={() => share(url, name)}>
              Share
            </button>
          </div>
        );
      })}
      <p role="status" className={styles.error}>
        {error}
      </p>
    </div>
  );
}
