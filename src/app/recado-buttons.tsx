"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

const KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "";
// Both components below re-check the subscription when the other one changes it.
const CHANGED = "ftg-push-changed";

// ios: iPhone/iPad in Safari, which only gets push once the page is opened from the Home Screen.
// later: the lifter closed the permission prompt without answering.
type Push = "loading" | "unsupported" | "ios" | "off" | "later" | "denied" | "on";

// pushManager.subscribe wants the VAPID key as bytes (Safari doesn't take the base64url string).
const bytes = (b64url: string) => Uint8Array.from(atob(b64url.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

const send = (method: string, url: string, body: unknown) =>
  fetch(url, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const standalone = () => matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;

async function detect(): Promise<Push> {
  if (!KEY || !("serviceWorker" in navigator) || !("PushManager" in window)) return isIos() && !standalone() ? "ios" : "unsupported";
  const sub = await (await navigator.serviceWorker.register("/sw.js")).pushManager.getSubscription();
  return sub ? "on" : Notification.permission === "denied" ? "denied" : "off";
}

function usePush() {
  const [push, setPush] = useState<Push>("loading");
  useEffect(() => {
    const check = () => detect().then(setPush, () => setPush("unsupported"));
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
  window.dispatchEvent(new Event(CHANGED));
}

/** Asks for permission and subscribes this browser. Returns the state when the lifter said no; throws when it failed. */
async function startTexts(): Promise<Push | undefined> {
  const permission = await Notification.requestPermission();
  if (permission !== "granted") return permission === "denied" ? "denied" : "later";
  const reg = await navigator.serviceWorker.ready;
  const subscription = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(KEY) });
  const res = await send("POST", "/push/subscribe", { subscription, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone });
  if (!res.ok) throw new Error(String(res.status));
  window.dispatchEvent(new Event(CHANGED));
}

const STOPPED = "Texts stopped. Your notes still land here.";

const MESSAGES: Record<Push, string> = {
  loading: "",
  off: "",
  later: "Maybe later. Tap again when you're ready.",
  on: "Your gym can text you now. Never between 10 pm and 8 am.",
  denied: "Texts are blocked for this site. Turn them back on in your browser's site settings.",
  ios: "On iPhone, add this page to your Home Screen (Share, then Add to Home Screen) and open it from there to get texts.",
  unsupported: "This browser can't get texts. Your notes still land here.",
};

/** "Let your gym text you", "Stop the texts" and the demo "Get a note now". Shown after the first Logbook. */
export function RecadoButtons() {
  const router = useRouter();
  const [push, setPush] = usePush();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");

  async function letGymText() {
    setBusy(true);
    setStatus("");
    try {
      const no = await startTexts();
      if (no) setPush(no);
    } catch {
      setStatus("Your gym couldn't get your number. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function stop() {
    setBusy(true);
    setStatus("");
    try {
      await stopTexts();
      setStatus(STOPPED);
    } catch {
      setStatus("Your gym didn't hear you. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function sendNow() {
    setBusy(true);
    setStatus("");
    try {
      const res = await send("POST", "/push/recado", {});
      if (res.status === 429) return setStatus("Give your gym a moment. It just wrote to you.");
      if (!res.ok) throw new Error(String(res.status));
      const { pushed } = (await res.json()) as { pushed: number };
      if (pushed > 0) setStatus("Sent. Check your notifications.");
      else setStatus(push === "on" ? "Your phone didn't pick up. Left in your notes below." : "Left in your notes below.");
      router.refresh();
    } catch {
      setStatus("Your gym couldn't write right now. Try again.");
    } finally {
      setBusy(false);
    }
  }

  const canAsk = push === "loading" || push === "off" || push === "later";
  return (
    <div className="recado-actions">
      {canAsk && (
        <>
          <p>Your equipment will text you when you skip your usual day. One a day at most, three a week, never at night.</p>
          {/* Rendered (disabled) while loading so the layout doesn't jump. */}
          <button type="button" className="tape" onClick={letGymText} disabled={busy || push === "loading"}>
            Let your gym text you
          </button>
        </>
      )}
      <span className="try">
        <button type="button" className="plain" onClick={sendNow} disabled={busy}>
          Get a note now
        </button>
        <span className="muted">try it</span>
      </span>
      <p className="muted" role="status">
        {status || MESSAGES[push]}
      </p>
      {/* Discreet on purpose: turning texts off shouldn't be the loudest thing in the section. */}
      {push === "on" && (
        <button type="button" className="link" onClick={stop} disabled={busy}>
          Stop the texts
        </button>
      )}
    </div>
  );
}

/** "Let your gym text you" as a switch, in the menu sheet. Off where this browser can't get texts, with the reason. */
export function TextsSwitch() {
  const [push, setPush] = usePush();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const on = push === "on";
  const can = on || push === "off" || push === "later";

  async function toggle() {
    if (!can || busy) return;
    setBusy(true);
    setError("");
    try {
      if (on) await stopTexts();
      else {
        const no = await startTexts();
        if (no) setPush(no);
      }
    } catch {
      setError(on ? "Your gym didn't hear you. Try again." : "Your gym couldn't get your number. Try again.");
    } finally {
      setBusy(false);
    }
  }

  const line = error || (on ? "On. At most one note a day, never at night." : can || push === "loading" ? "Off. Your notes still land in the menu." : MESSAGES[push]);
  return (
    <div className="row switch-row">
      <span className="row-text">
        <span className="row-title" id="texts-label">Let your gym text you</span>
        <span className="row-sub" id="texts-line" role="status">{line}</span>
      </span>
      {/* aria-disabled, not disabled: it stays in the Tab order so the line above (its description) is heard. */}
      <button
        type="button"
        role="switch"
        className="switch"
        aria-checked={on}
        aria-labelledby="texts-label"
        aria-describedby="texts-line"
        aria-disabled={!can || busy || undefined}
        aria-busy={busy}
        onClick={toggle}
      />
    </div>
  );
}
