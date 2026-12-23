"use client";

import { track } from "@vercel/analytics";
import { useRouter } from "next/navigation";
import { useEffect, useId, useState } from "react";

const KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "";
// Both components below re-check the subscription when the other one changes it.
const CHANGED = "ftg-push-changed";

// ios: iPhone/iPad in Safari, which only gets push once the page is opened from the Home Screen.
// later: the lifter closed the permission prompt without answering.
// expired: texts were on, but the server gave up on this browser (the push service answered 404/410, or Erase).
type Push = "loading" | "unsupported" | "ios" | "off" | "later" | "denied" | "on" | "expired";

// pushManager.subscribe wants the VAPID key as bytes (Safari doesn't take the base64url string).
const bytes = (b64url: string) => Uint8Array.from(atob(b64url.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

const send = (method: string, url: string, body: unknown) =>
  fetch(url, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const standalone = () => matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;

/**
 * The browser may still hold a subscription the server gave up on (the push service answered 404/410, or Erase):
 * then it's expired, and the stale one is dropped so "Let your gym text you" makes a fresh one. If the check fails, trust the browser.
 */
export async function detect(): Promise<Push> {
  if (!KEY || !("serviceWorker" in navigator) || !("PushManager" in window)) return isIos() && !standalone() ? "ios" : "unsupported";
  const sub = await (await navigator.serviceWorker.register("/sw.js")).pushManager.getSubscription();
  if (sub) {
    const res = await fetch(`/push/subscribe?endpoint=${encodeURIComponent(sub.endpoint)}`).catch(() => null);
    const { state } = res?.ok ? ((await res.json()) as { state: "on" | "off" | "other" }) : { state: "on" };
    if (state === "on") return "on";
    if (state === "off") {
      await sub.unsubscribe().catch(() => {});
      return "expired";
    }
  }
  return Notification.permission === "denied" ? "denied" : "off";
}

// One detect() per page load for every component (each would GET and unsubscribe on its own); changed() starts a new one.
let detecting: Promise<Push> | null = null;
export const sharedDetect = () => (detecting ??= detect());
function changed() {
  detecting = null;
  window.dispatchEvent(new Event(CHANGED));
}

function usePush() {
  const [push, setPush] = useState<Push>("loading");
  useEffect(() => {
    const check = () => sharedDetect().then(setPush, () => setPush("unsupported"));
    check();
    window.addEventListener(CHANGED, check);
    return () => window.removeEventListener(CHANGED, check);
  }, []);
  return [push, setPush] as const;
}

/** Forgets the subscription on the server first, then in the browser. */
async function stopTexts() {
  const sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
  if (sub) {
    const res = await send("DELETE", "/push/subscribe", { endpoint: sub.endpoint });
    if (!res.ok) throw new Error(String(res.status));
    await sub.unsubscribe();
  }
  changed();
}

/** Asks for permission and subscribes this browser. Returns the state when the lifter said no; throws when it failed. */
async function startTexts(): Promise<Push | undefined> {
  const permission = await Notification.requestPermission();
  if (permission !== "granted") return permission === "denied" ? "denied" : "later";
  const reg = await navigator.serviceWorker.ready;
  const subscription = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(KEY) });
  const res = await send("POST", "/push/subscribe", { subscription, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone });
  if (!res.ok) throw new Error(String(res.status));
  changed();
}

const NO_FACTS = "Your gym hasn't seen enough workouts to say anything yet. Log a few more in Hevy and it will.";

const MESSAGES: Record<Push, string> = {
  loading: "",
  off: "",
  later: "Maybe later. Tap again when you're ready.",
  on: "Your gym can text you now. Never between 10 pm and 8 am.",
  denied: "Texts are blocked for this site. Turn them back on in your browser's site settings.",
  ios: "On iPhone, add this page to your Home Screen (Share, then Add to Home Screen) and open it from there to get texts.",
  unsupported: "This browser can't get texts. Your notes still land here.",
  expired: "Your gym lost your number. Tap Let your gym text you to get texts again.",
};

/** The demo "Get a note now", a row in the menu under the texts switch. The note lands on today's page and on the bell. */
export function RecadoButtons() {
  const router = useRouter();
  const [push] = usePush();
  const [busy, setBusy] = useState(false);
  const [quiet, setQuiet] = useState(false);
  const [status, setStatus] = useState("");
  const statusId = useId();

  async function sendNow() {
    setBusy(true);
    setStatus("");
    try {
      const res = await send("POST", "/push/recado", {});
      if (res.status === 429) return setStatus("Give your gym a moment. It just wrote to you.");
      const conflict = res.status === 409 && ((await res.clone().json()) as { error?: string }).error;
      if (conflict === "reconnect hevy") return setStatus("Reconnect Hevy first. Your gym can't read you right now.");
      if (conflict === "day full") return setStatus("Today's page is full. Three notes a day, tops. Try again tomorrow.");
      // Nothing to write about yet: trying again won't change that until a new workout lands, so the button goes quiet.
      if (conflict === "no facts yet") return setQuiet(true), setStatus(NO_FACTS);
      if (!res.ok) throw new Error(String(res.status));
      const { pushed } = (await res.json()) as { pushed: number };
      if (pushed > 0) setStatus("Sent. Check your notifications.");
      else setStatus(push === "on" ? "Your phone didn't pick up. Left on today's page." : "Left on today's page.");
      router.refresh();
    } catch {
      setStatus("Your gym couldn't write right now. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {/* aria-disabled, not disabled: it stays in the Tab order and the status says why. The status is a sibling, not
          inside the button: the button's name stays "Get a note now" and the live region is read the same everywhere. */}
      <button type="button" className="row" onClick={quiet ? undefined : sendNow} aria-busy={busy} aria-disabled={quiet || busy || undefined} aria-describedby={statusId}>
        <span className="row-text">
          <span className="row-title">Get a note now</span>
          <span className="row-sub">Your gym leaves one on today&rsquo;s page. Try it.</span>
        </span>
        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M9 5l7 7-7 7" />
        </svg>
      </button>
      <p className="row-sub row-status" role="status" id={statusId}>
        {busy ? "Your gym is writing…" : status}
      </p>
    </>
  );
}

/** "Let your gym text you" as a switch, in the menu sheet. Off where this browser can't get texts, with the reason. */
export function TextsSwitch() {
  const [push, setPush] = usePush();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const id = useId();
  const on = push === "on";
  const can = on || push === "off" || push === "later" || push === "expired";

  async function toggle() {
    if (!can || busy) return;
    setBusy(true);
    setError("");
    try {
      if (on) {
        await stopTexts();
        track("notes_disabled");
      } else {
        const no = await startTexts();
        if (no) setPush(no);
        else track("notes_enabled");
      }
    } catch {
      setError(on ? "Your gym didn't hear you. Try again." : "Your gym couldn't get your number. Try again.");
    } finally {
      setBusy(false);
    }
  }

  const line = error || (on ? "On. At most one note a day, never at night." : push === "expired" ? MESSAGES.expired : can || push === "loading" ? "Off. Your notes still land on your board." : MESSAGES[push]);
  return (
    <div className="row switch-row">
      <span className="row-text">
        <span className="row-title" id={`${id}-label`}>Let your gym text you</span>
        <span className="row-sub" id={`${id}-line`} role="status">{line}</span>
      </span>
      {/* aria-disabled, not disabled: it stays in the Tab order so the line above (its description) is heard. */}
      <button
        type="button"
        role="switch"
        className="switch"
        aria-checked={on}
        aria-labelledby={`${id}-label`}
        aria-describedby={`${id}-line`}
        aria-disabled={!can || busy || undefined}
        aria-busy={busy}
        onClick={toggle}
      />
    </div>
  );
}
