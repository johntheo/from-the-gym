"use client";

import { track } from "@vercel/analytics";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Sheet } from "./sheet";

// The diary's client side: read tracking, the bell, the first diary's refresh and announcements, the handwriting.

const READ_AFTER_MS = 2_000;
const FLUSH_MS = 1_000;
const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

// Notes read and not yet sent: one batch a second, or a beacon when the page goes away.
const queue = new Set<string>();
let flushTimer: ReturnType<typeof setTimeout> | undefined;
let refresh: (() => void) | null = null;

function flush() {
  clearTimeout(flushTimer);
  if (!queue.size) return;
  const ids = [...queue];
  queue.clear();
  fetch("/entries/read", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ids }), keepalive: true })
    .then((res) => res.ok && refresh?.())
    .catch(() => {}); // not marked: still "new" next visit, nothing lost
}

/** The note (an element with data-unread) counts as read: its tape goes, and the server hears within a second. */
export function markRead(id: string) {
  const el = document.getElementById(id);
  if (el?.dataset.unread === undefined) return;
  el.classList.add("read-now");
  delete el.dataset.unread;
  queue.add(id);
  clearTimeout(flushTimer);
  flushTimer = setTimeout(flush, FLUSH_MS);
}

/** Takes the lifter to a note (from the bell or a push's /#id): scrolls there (to its day if it's the day's first), focuses it, and it's read. */
export function goTo(id: string) {
  const el = document.getElementById(id);
  if (!el) return;
  const target = el.previousElementSibling ? el : (el.closest("section") ?? el);
  target.scrollIntoView({ block: "start", behavior: reduced() ? "auto" : "smooth" });
  el.focus({ preventScroll: true });
  el.classList.remove("found", "faded");
  el.classList.add("found");
  setTimeout(() => el.classList.add("faded"), 2_400);
  setTimeout(() => el.classList.remove("found", "faded"), 3_000);
  markRead(id);
}

/**
 * A note is read once ≥ 50% of it was on screen for 2 s in a row; scrolling away before that starts over, and a hidden
 * tab pauses. `ids`: the unread notes on the page (the effect restarts when the server sends new ones).
 */
export function ReadTracker({ ids }: { ids: string[] }) {
  const router = useRouter();
  const key = ids.join();
  useEffect(() => {
    refresh = () => router.refresh();
    const visible = new Set<string>();
    const timers = new Map<string, ReturnType<typeof setTimeout>>();
    const stop = (id: string) => (clearTimeout(timers.get(id)), timers.delete(id));
    // Behind an open sheet (bell, menu, share) a note isn't being read.
    const covered = () => !!document.querySelector("dialog[open]");
    const start = (id: string) => {
      if (timers.has(id) || document.visibilityState !== "visible" || covered()) return;
      timers.set(id, setTimeout(() => (timers.delete(id), covered() ? undefined : markRead(id)), READ_AFTER_MS));
    };
    // A sheet closed: the notes in view start their 2 s again.
    const onClose = () => {
      [...timers.keys()].forEach(stop);
      visible.forEach(start);
    };
    const io = new IntersectionObserver(
      (seen) => {
        for (const e of seen) {
          const id = (e.target as HTMLElement).id;
          if (e.isIntersecting && e.intersectionRatio >= 0.5) {
            visible.add(id);
            start(id);
          } else {
            visible.delete(id);
            stop(id);
          }
        }
      },
      { threshold: 0.5 },
    );
    document.querySelectorAll<HTMLElement>("[data-unread]").forEach((el) => io.observe(el));
    const onVisibility = () => {
      if (document.visibilityState === "visible") return visible.forEach(start);
      [...timers.keys()].forEach(stop);
      onHide(); // iOS home-screen apps often skip pagehide
    };
    const onHash = () => goTo(decodeURIComponent(location.hash.slice(1)));
    // Going away: send what's left as a beacon (text/plain is fine, the route reads the body).
    function onHide() {
      if (!queue.size) return;
      navigator.sendBeacon("/entries/read", JSON.stringify({ ids: [...queue] }));
      queue.clear();
    }
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("hashchange", onHash);
    window.addEventListener("pagehide", onHide);
    document.addEventListener("close", onClose, true); // a dialog's close doesn't bubble: capture it
    if (location.hash.length > 1) onHash();
    return () => {
      refresh = null;
      io.disconnect();
      timers.forEach(clearTimeout);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("hashchange", onHash);
      window.removeEventListener("pagehide", onHide);
      document.removeEventListener("close", onClose, true);
    };
  }, [key, router]);
  return null;
}

export type BellItem = { id: string; art: string; name: string; day: string; first: string; kind: "entry" | "note" };

const BellIcon = () => (
  <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
    <path d="M5.2 17.1 C6.3 15.6 6.9 13.9 6.8 11.4 C6.7 7.9 9 5.3 12.1 5.3 C15.1 5.4 17.3 7.9 17.2 11.3 C17.1 13.9 17.7 15.6 18.9 17 C14.4 17.4 9.7 17.5 5.2 17.1 Z M12 3.2 L12.1 5.3 M10 19.4 C10.6 20.6 13.3 20.7 14 19.3" />
  </svg>
);

/** The bell next to the menu: how many notes are unread, and the sheet that lists them. `quiet`: The Locker's doodle for the empty sheet. */
export function Bell({ items, quiet }: { items: BellItem[]; quiet: string }) {
  const n = items.length;
  return (
    <Sheet
      title="New on your board"
      label={n ? `Notifications, ${n} unread` : "Notifications"}
      buttonClass="menu bell"
      event="bell_open"
      button={
        <>
          <BellIcon />
          {n > 0 && (
            <span key={n} className="count" aria-hidden>
              {n > 9 ? "9+" : n}
            </span>
          )}
        </>
      }
    >
      <BellList items={items} quiet={quiet} />
    </Sheet>
  );
}

function BellList({ items, quiet }: { items: BellItem[]; quiet: string }) {
  const router = useRouter();
  const [done, setDone] = useState(false);
  const [status, setStatus] = useState("");
  const empty = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (done) empty.current?.focus();
  }, [done]);

  async function markAll() {
    setStatus("");
    const res = await fetch("/entries/read-all", { method: "POST" }).catch(() => null);
    if (!res?.ok) return setStatus("Your gym didn't hear you. Try again.");
    track("mark_all_read");
    document.querySelectorAll<HTMLElement>("[data-unread]").forEach((el) => {
      el.classList.add("read-now");
      delete el.dataset.unread;
    });
    setDone(true);
    setStatus("All notes marked as read.");
    router.refresh();
  }

  return (
    <>
      {done || !items.length ? (
        <div className="quiet" ref={empty} tabIndex={-1}>
          <span className="mini" aria-hidden dangerouslySetInnerHTML={{ __html: quiet }} />
          <p className="said">Nothing new. The gym is quiet.</p>
          <p className="by">The Locker</p>
          {done && <p className="muted">All caught up. New notes land here first.</p>}
        </div>
      ) : (
        <>
          <ul className="bell-list" aria-label={`${items.length} unread`}>
            {items.map((it) => (
              <li key={it.id}>
                <a
                  className="row bell-row"
                  href={`#${it.id}`}
                  onClick={(e) => {
                    // In-page: close the sheet like its Close button (history and focus), then go to the note.
                    e.preventDefault();
                    e.stopPropagation();
                    e.currentTarget.closest("dialog")?.close();
                    setTimeout(() => goTo(it.id), 50);
                  }}
                >
                  <span className="mini" aria-hidden dangerouslySetInnerHTML={{ __html: it.art }} />
                  <span className="row-text">
                    <span className="who-line">
                      {it.name} <span>· {it.day}</span>
                    </span>
                    <span className="first">{it.first}</span>
                    <span className="row-sub">{it.kind === "entry" ? "About your workout" : "Left in your locker"}</span>
                  </span>
                </a>
              </li>
            ))}
          </ul>
          <button type="button" className="plain wide" onClick={markAll}>
            Mark all as read
          </button>
        </>
      )}
      {/* The success is only said (the quiet state shows it); an error stays on screen. */}
      <p role="status" className={done ? "sr-only" : "muted"}>
        {status}
      </p>
    </>
  );
}

/** First diary: refresh every 2 s while days are still being written, until `until` (ms), then once more. */
export function DiaryPoll({ until }: { until: number }) {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => {
      router.refresh();
      if (Date.now() > until) clearInterval(t);
    }, 2_000);
    return () => clearInterval(t);
  }, [until, router]);
  return null;
}

/** Says each day as it lands ("Thu, Dec 17 is ready."), and the end. Never the letters being written. */
export function DiaryAnnouncer({ ready, done }: { ready: string[]; done: boolean }) {
  const seen = useRef<{ ready: string[]; done: boolean } | null>(null);
  const [message, setMessage] = useState("");
  const key = ready.join("|");
  useEffect(() => {
    const before = seen.current;
    seen.current = { ready, done };
    if (!before) return; // what was there on load isn't news
    const fresh = ready.filter((d) => !before.ready.includes(d)).map((d) => `${d} is ready.`);
    if (done && !before.done) fresh.push(`Your diary is ready. ${ready.length} ${ready.length === 1 ? "day" : "days"}.`);
    if (fresh.length) setMessage(fresh.join(" "));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` stands for `ready`
  }, [key, done]);
  return (
    <p role="status" className="sr-only">
      {message}
    </p>
  );
}

// The pen's timing (docs/design/diary/README.md, Animação): per letter, a breath after spaces and punctuation.
const T = { step: 62, space: 90, punct: 140, line: 480, hold: 1_600, fade: 320, reduced: 3_600 };

/** One phrase as letters with their delays, and when the last one starts. */
export function penDelays(phrase: string) {
  let t = 0;
  const words = phrase.split(" ").map((word, i) => {
    if (i) t += T.space - T.step;
    return [...word].map((ch) => {
      const d = t;
      t += /[.,…]/.test(ch) ? T.punct : T.step;
      return { ch, d };
    });
  });
  return { words, total: t };
}

/**
 * The Locker's handwriting: each phrase written letter by letter, underlined, held, faded, then the next (looping).
 * Reduced motion: the whole phrase at once, a fade, a new one every 3.6 s. Decoration: aria-hidden, say it elsewhere.
 */
export function Handwriting({ phrases, className }: { phrases: string[]; className?: string }) {
  const [i, setI] = useState(0);
  const [out, setOut] = useState(false);
  const { words, total } = penDelays(phrases[i % phrases.length]);
  useEffect(() => {
    let t2: ReturnType<typeof setTimeout> | undefined;
    const t1 = setTimeout(
      () => {
        setOut(true);
        t2 = setTimeout(() => (setOut(false), setI((x) => x + 1)), T.fade);
      },
      reduced() ? T.reduced : total + 80 + T.line + T.hold,
    );
    return () => (clearTimeout(t1), clearTimeout(t2));
  }, [i, total]);
  return (
    <span className={className} aria-hidden>
      <span key={i} className={out ? "write out" : "write"} style={{ "--total": `${total}ms` } as CSSProperties}>
        {words.map((w, j) => (
          <span key={j}>
            {j > 0 && " "}
            <span className="w">
              {w.map(({ ch, d }, k) => (
                <span key={k} className="ch" style={{ "--d": `${d}ms` } as CSSProperties}>
                  {ch}
                </span>
              ))}
            </span>
          </span>
        ))}
        <svg className="uline" viewBox="0 0 100 8" preserveAspectRatio="none" aria-hidden>
          <path pathLength={1} d="M1 5 C20 3 45 6.5 70 4.2 S94 3.6 99 4.8" />
        </svg>
      </span>
    </span>
  );
}
