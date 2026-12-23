"use client";

import { track } from "@vercel/analytics";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { AttachToHevy } from "./attach-to-hevy";
import type { CardFormat } from "./card";
import styles from "./card-actions.module.css";
import { cardFileName } from "./file-name";

const DOWNLOADS: [CardFormat, string][] = [
  ["9x16", "Story 9:16"],
  ["1x1", "Square 1:1"],
];

/** The paper plane: Share, on each bilhete and in the sheet. */
export const PlaneIcon = () => (
  <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
    <path d="M21 3L3 10.5l7 2.5 2.5 7L21 3zM10 13l11-10" />
  </svg>
);
const DownloadIcon = () => (
  <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M12 4v11M7 10l5 5 5-5M5 20h14" />
  </svg>
);
const SHARED: CardFormat = "9x16";

// The rendered Story card per URL, for this tab. A failed render is dropped, so the next opening tries again.
const cards = new Map<string, Promise<File>>();
export function cardFile(url: string, fileName: string): Promise<File> {
  let card = cards.get(url);
  if (!card) {
    card = fetch(url).then(async (res) => {
      if (!res.ok) throw new Error(`card ${res.status}`);
      return new File([await res.blob()], fileName, { type: "image/png" });
    });
    card.catch(() => cards.delete(url));
    cards.set(url, card);
  }
  return card;
}

/**
 * Share to Story (Web Share API with the 9:16 card; a download where files can't be shared), the two downloads and,
 * on a page from one workout, "Add to my Hevy workout". In each bilhete's share sheet and on /entries/:id.
 * `caption` adds the 9:16 preview with a line about the page.
 */
export function CardActions({
  entryId,
  createdAt,
  timeZone,
  attachToHevy,
  caption,
  sub = "Story card, 9:16. Your phone picks where it goes.",
}: {
  entryId: string;
  createdAt: Date;
  timeZone?: string;
  attachToHevy?: { off: string | null; added: boolean; workoutId: string | null };
  caption?: ReactNode;
  sub?: string;
}) {
  const url = (format: CardFormat) => `/entries/${entryId}/card/${format}`;
  const name = (format: CardFormat) => cardFileName({ id: entryId, createdAt, timeZone }, format);
  const [file, setFile] = useState<File | null>(null);
  const [failed, setFailed] = useState(false);
  const [status, setStatus] = useState("");

  // Fetched on mount, not on tap: the render takes 1–4 s and iOS drops the tap's permission to share by then.
  // Cached per page, so reopening the share sheet doesn't render the card again.
  useEffect(() => {
    let live = true;
    cardFile(url(SHARED), name(SHARED))
      .then((f) => live && setFile(f))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- url/name only depend on the entry
  }, [entryId]);

  const hasCaption = !!caption;
  const preview = useMemo(() => (file && hasCaption ? URL.createObjectURL(file) : ""), [file, hasCaption]);
  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);

  const canShare = !!file && !!navigator.canShare?.({ files: [file] });
  const busy = !file && !failed;

  async function share() {
    if (!file) return;
    track("share_story");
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
      {caption && (
        <div className={styles.preview}>
          {/* eslint-disable-next-line @next/next/no-img-element -- a blob: URL of the card we already fetched */}
          {preview ? <img src={preview} width={1080} height={1920} alt="" /> : <span className={styles.thumb} aria-hidden />}
          <p>
            {caption}
            <span className={styles.sub}>{sub}</span>
          </p>
        </div>
      )}
      <button type="button" className={styles.share} onClick={share} disabled={!file} aria-busy={busy}>
        <PlaneIcon />
        {busy ? "Folding the page…" : "Share to Story"}
      </button>
      <p role="status" className={styles.status}>
        {failed ? "Couldn't fold that page. Try a download." : status}
      </p>
      <h3 className={styles.label}>Download</h3>
      <div className={styles.downloads}>
        {DOWNLOADS.map(([format, label]) => (
          <a key={format} className={styles.download} href={url(format)} download={name(format)} onClick={() => track("card_download", { format })}>
            <DownloadIcon />
            {label}
          </a>
        ))}
      </div>
      {attachToHevy && (
        <>
          <h3 className={styles.label}>Hevy</h3>
          <AttachToHevy entryId={entryId} off={attachToHevy.off} added={attachToHevy.added} workoutId={attachToHevy.workoutId} />
        </>
      )}
    </div>
  );
}
