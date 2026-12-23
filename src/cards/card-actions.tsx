"use client";

import { useEffect, useState } from "react";
import { AttachToHevy } from "./attach-to-hevy";
import type { CardFormat } from "./card";
import styles from "./card-actions.module.css";

const DOWNLOADS: [CardFormat, string][] = [
  ["1x1", "For Hevy (square)"],
  ["9x16", "For Stories"],
];
const SHARED: CardFormat = "9x16";

/** Share (Web Share API, the Stories card) plus downloads, for one saved entry, on its page (/entries/:id, linked from each Logbook bilhete), plus "Add to my Hevy workout". */
export function CardActions({ entryId, attachToHevy }: { entryId: string; attachToHevy?: { off: string | null; added: boolean } }) {
  const url = (format: CardFormat) => `/entries/${entryId}/card/${format}`;
  const name = (format: CardFormat) => `from-the-gym-${format}.png`;
  const [file, setFile] = useState<File | null>(null);
  const [failed, setFailed] = useState(false);
  const [status, setStatus] = useState("");

  // Fetched on mount, not on tap: the render takes 1–4 s and iOS drops the tap's permission to share by then.
  // shortcut: one render per mounted CardActions; render on demand if the Logbook shows many entries.
  useEffect(() => {
    let live = true;
    fetch(url(SHARED))
      .then((res) => {
        if (!res.ok) throw new Error(`card ${res.status}`);
        return res.blob();
      })
      .then((blob) => live && setFile(new File([blob], name(SHARED), { type: "image/png" })))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- url/name only depend on entryId
  }, [entryId]);

  const canShare = !!file && !!navigator.canShare?.({ files: [file] });
  const busy = !file && !failed;

  async function share() {
    if (!file) return;
    setStatus("");
    if (!canShare) {
      // No file sharing here (most desktops): save it, and say what to do next.
      const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(file), download: file.name });
      a.click();
      URL.revokeObjectURL(a.href);
      return setStatus("Saved. Post it from your photos.");
    }
    try {
      await navigator.share({ files: [file], title: "From the Gym" });
    } catch (err) {
      if ((err as Error).name !== "AbortError") setStatus("Couldn't share that page. Try a download.");
    }
  }

  return (
    <div className={styles.actions}>
      <button type="button" className={styles.share} onClick={share} disabled={!file} aria-busy={busy}>
        {busy ? "Folding the page…" : failed ? "Share" : canShare ? "Share" : "Save to share"}
      </button>
      <div className={styles.downloads}>
        {DOWNLOADS.map(([format, label]) => (
          <a key={format} className={styles.download} href={url(format)} download={name(format)}>
            Download · {label}
          </a>
        ))}
      </div>
      <p role="status" className={styles.status}>
        {failed ? "Couldn't fold that page. Try a download." : status}
      </p>
      {attachToHevy && <AttachToHevy entryId={entryId} off={attachToHevy.off} added={attachToHevy.added} />}
    </div>
  );
}
